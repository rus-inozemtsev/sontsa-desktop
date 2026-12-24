//! Sign-in with the account of plotno through the browser.
//!
//! @see https://www.rfc-editor.org/rfc/rfc7636
//! @see https://www.rfc-editor.org/rfc/rfc8252
//! @see https://www.rfc-editor.org/rfc/rfc8707
//! @see https://better-auth.com/docs/plugins/oauth-provider
//! @see https://openid.net/specs/openid-connect-core-1_0.html#UserInfo
//! @see https://docs.rs/keyring/4/keyring/v1/struct.Entry.html
//! @see https://docs.rs/ureq/latest/ureq/struct.Agent.html

use std::{
    fmt::Display,
    fs, io,
    path::PathBuf,
    sync::{
        LazyLock, Mutex, MutexGuard, PoisonError,
        atomic::{AtomicUsize, Ordering},
    },
    time::{Duration, SystemTime},
};

use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use keyring::Entry;
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, async_runtime};
use tauri_plugin_opener::OpenerExt;
use ureq::{Agent, Body, http::Response};
use url::Url;

use crate::{callback::Callback, focus_main_window};

/// Address of the auth API.
const AUTH_URL: &str = match option_env!("SONTSA_AUTH_URL") {
    Some(url) => url,
    None => "https://auth.plotno.by/api/auth",
};

/// Service for which the tokens are issued.
const RESOURCE: &str = "https://sontsa.plotno.by";

/// Identifier of the app in the auth service.
const CLIENT_ID: &str = "sontsa-desktop";

/// Permissions that the app requests.
const SCOPE: &str = "openid profile email offline_access";

/// Name of the file with the name and the email of the user.
const FILE_NAME: &str = "account.json";

/// Longest duration of a request.
const TIMEOUT: Duration = Duration::from_secs(20);

/// Time before the expiration at which an access token is replaced.
const EXPIRY_MARGIN: Duration = Duration::from_secs(60);

/// Access token with the time of its replacement.
struct AccessToken {
    value: String,
    replace_at: SystemTime,
}

/// Current access token. The lock also prevents parallel changes of the refresh token.
static ACCESS: Mutex<Option<AccessToken>> = Mutex::new(None);

/// Number of the latest sign-in attempt.
static ATTEMPT: AtomicUsize = AtomicUsize::new(0);

/// HTTP client. Answers with an error status are returned as usual answers.
static CLIENT: LazyLock<Agent> = LazyLock::new(|| {
    Agent::config_builder()
        .timeout_global(Some(TIMEOUT))
        .http_status_as_error(false)
        .max_redirects(0)
        .build()
        .into()
});

/// Answer of the token address.
#[derive(Deserialize)]
struct Tokens {
    access_token: String,
    refresh_token: String,
    expires_in: u64,
}

/// Error answer of the token address.
#[derive(Deserialize)]
struct Rejection {
    error: String,
}

/// Name and email of the signed-in user.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Account {
    name: Option<String>,
    email: String,
}

/// Returns the text of an error.
pub fn into_text(error: impl Display) -> String {
    error.to_string()
}

/// Returns the text of an error of the HTTP client.
fn describe_error(error: ureq::Error) -> String {
    match error {
        ureq::Error::Io(_)
        | ureq::Error::HostNotFound
        | ureq::Error::ConnectionFailed
        | ureq::Error::Timeout(_) => "There is no connection to the sign-in server.".into(),
        error => error.to_string(),
    }
}

/// Reads the JSON of a successful answer.
fn read_answer<T: DeserializeOwned>(mut answer: Response<Body>) -> Result<T, String> {
    match answer.status().as_u16() {
        200 => answer.body_mut().read_json().map_err(into_text),
        status => Err(format!("The sign-in server answered with status {status}.")),
    }
}

/// Returns the system storage of the refresh token. A development build has its own one.
fn token_entry(app: &AppHandle) -> Result<Entry, String> {
    let identifier = &app.config().identifier;
    let service = if tauri::is_dev() {
        format!("{identifier}.dev")
    } else {
        identifier.clone()
    };
    Entry::new(&service, CLIENT_ID).map_err(into_text)
}

/// Returns the path of the file with the account.
fn file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = app.path().app_config_dir().map_err(into_text)?;
    Ok(folder.join(FILE_NAME))
}

/// Writes the account to the file.
fn store(app: &AppHandle, account: &Account) -> Result<(), String> {
    let path = file_path(app)?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(into_text)?;
    }
    let content = serde_json::to_vec_pretty(account).map_err(into_text)?;
    fs::write(path, content).map_err(into_text)
}

/// Generates a random text that is safe in addresses.
fn random_text() -> Result<String, String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(into_text)?;
    Ok(BASE64_URL_SAFE_NO_PAD.encode(bytes))
}

/// Returns the address of the sign-in page.
fn authorize_url(redirect_uri: &str, state: &str, verifier: &str) -> Result<Url, String> {
    let challenge = BASE64_URL_SAFE_NO_PAD.encode(Sha256::digest(verifier));
    Url::parse_with_params(
        &format!("{AUTH_URL}/oauth2/authorize"),
        [
            ("response_type", "code"),
            ("client_id", CLIENT_ID),
            ("redirect_uri", redirect_uri),
            ("scope", SCOPE),
            ("resource", RESOURCE),
            ("state", state),
            ("code_challenge", &challenge),
            ("code_challenge_method", "S256"),
        ],
    )
    .map_err(into_text)
}

/// Sends a form to the token address.
fn send_grant(grant: &[(&str, &str)]) -> Result<Response<Body>, String> {
    let common = [("client_id", CLIENT_ID), ("resource", RESOURCE)];
    CLIENT
        .post(format!("{AUTH_URL}/oauth2/token"))
        .send_form(grant.iter().copied().chain(common))
        .map_err(describe_error)
}

/// Tells whether the auth service answered that the grant is not valid any more.
fn is_grant_rejected(answer: &mut Response<Body>) -> bool {
    answer.status().is_client_error()
        && answer
            .body_mut()
            .read_json::<Rejection>()
            .is_ok_and(|rejection| rejection.error == "invalid_grant")
}

/// Exchanges the code of the browser for tokens.
fn request_tokens(code: &str, redirect_uri: &str, verifier: &str) -> Result<Tokens, String> {
    read_answer(send_grant(&[
        ("grant_type", "authorization_code"),
        ("code", code),
        ("redirect_uri", redirect_uri),
        ("code_verifier", verifier),
    ])?)
}

/// Locks the current access token.
fn lock_access() -> MutexGuard<'static, Option<AccessToken>> {
    ACCESS.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Saves new tokens and returns the access token.
fn accept_tokens(
    app: &AppHandle,
    access: &mut Option<AccessToken>,
    tokens: Tokens,
) -> Result<String, String> {
    token_entry(app)?
        .set_password(&tokens.refresh_token)
        .map_err(into_text)?;
    let lifetime = Duration::from_secs(tokens.expires_in).saturating_sub(EXPIRY_MARGIN);
    *access = Some(AccessToken {
        value: tokens.access_token.clone(),
        replace_at: SystemTime::now() + lifetime,
    });
    Ok(tokens.access_token)
}

/// Deletes the account and the tokens from this computer and returns the refresh token if there was one.
fn forget(app: &AppHandle, access: &mut Option<AccessToken>) -> Result<Option<String>, String> {
    *access = None;
    let entry = token_entry(app)?;
    let refresh_token = match entry.get_password() {
        Ok(token) => Some(token),
        Err(keyring::Error::NoEntry) => None,
        Err(error) => return Err(into_text(error)),
    };
    if refresh_token.is_some() {
        entry.delete_credential().map_err(into_text)?;
    }
    match fs::remove_file(file_path(app)?) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(into_text(error)),
        _ => Ok(refresh_token),
    }
}

/// Requests the name and the email of the user.
fn request_account(access_token: &str) -> Result<Account, String> {
    let answer = CLIENT
        .get(format!("{AUTH_URL}/oauth2/userinfo"))
        .header("Authorization", format!("Bearer {access_token}"))
        .call()
        .map_err(describe_error)?;
    read_answer(answer)
}

/// Revokes the refresh token in the auth service.
fn revoke(refresh_token: &str) -> Result<(), ureq::Error> {
    CLIENT
        .post(format!("{AUTH_URL}/oauth2/revoke"))
        .send_form([
            ("client_id", CLIENT_ID),
            ("token", refresh_token),
            ("token_type_hint", "refresh_token"),
        ])
        .map(|_| ())
}

/// Returns the saved account, or nothing if the user is not signed in.
#[tauri::command]
pub fn get_account(app: AppHandle) -> Result<Option<Account>, String> {
    match fs::read(file_path(&app)?) {
        Ok(content) => serde_json::from_slice(&content)
            .map(Some)
            .map_err(into_text),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(into_text(error)),
    }
}

/// Signs the user in through the browser.
///
/// - replaces the previous attempt
/// - opens the sign-in page and waits for the browser to return with a code
/// - exchanges the code for tokens and requests the account
/// - saves the refresh token and the account and shows the window
/// - returns nothing if the user declined or a newer attempt has started
#[tauri::command]
pub async fn sign_in(app: AppHandle) -> Result<Option<Account>, String> {
    let attempt = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    async_runtime::spawn_blocking(move || {
        let is_current = || ATTEMPT.load(Ordering::SeqCst) == attempt;
        let callback = Callback::listen()?;
        let state = random_text()?;
        let verifier = random_text()?;
        let page = authorize_url(&callback.redirect_uri, &state, &verifier)?;
        app.opener()
            .open_url(page, None::<&str>)
            .map_err(into_text)?;
        let Some(code) = callback.wait(&state, is_current)? else {
            return Ok(None);
        };
        let tokens = request_tokens(&code, &callback.redirect_uri, &verifier)?;
        let account = request_account(&tokens.access_token)?;
        let mut access = lock_access();
        if !is_current() {
            drop(access);
            revoke(&tokens.refresh_token).map_err(describe_error)?;
            return Ok(None);
        }
        accept_tokens(&app, &mut access, tokens)?;
        store(&app, &account)?;
        drop(access);
        focus_main_window(&app);
        Ok(Some(account))
    })
    .await
    .map_err(into_text)?
}

/// Returns an access token for the API of the site.
///
/// - returns the current token until the time of its replacement, unless a new one is requested
/// - otherwise exchanges the refresh token for new tokens
/// - signs the user out and returns nothing if there is no refresh token or the auth service rejects it
#[tauri::command]
pub async fn get_access_token(app: AppHandle, is_renewed: bool) -> Result<Option<String>, String> {
    async_runtime::spawn_blocking(move || {
        let mut access = lock_access();
        if let Some(token) = access.as_ref()
            && !is_renewed
            && SystemTime::now() < token.replace_at
        {
            return Ok(Some(token.value.clone()));
        }
        let refresh_token = match token_entry(&app)?.get_password() {
            Ok(token) => token,
            Err(keyring::Error::NoEntry) => {
                forget(&app, &mut access)?;
                return Ok(None);
            }
            Err(error) => return Err(into_text(error)),
        };
        let mut answer = send_grant(&[
            ("grant_type", "refresh_token"),
            ("refresh_token", &refresh_token),
        ])?;
        if is_grant_rejected(&mut answer) {
            forget(&app, &mut access)?;
            return Ok(None);
        }
        accept_tokens(&app, &mut access, read_answer(answer)?).map(Some)
    })
    .await
    .map_err(into_text)?
}

/// Signs the user out.
///
/// - cancels the sign-in that is in progress
/// - deletes the account and the refresh token from this computer
/// - revokes the refresh token in the auth service, and logs a warning if it fails
#[tauri::command]
pub async fn sign_out(app: AppHandle) -> Result<(), String> {
    ATTEMPT.fetch_add(1, Ordering::SeqCst);
    async_runtime::spawn_blocking(move || {
        let Some(refresh_token) = forget(&app, &mut lock_access())? else {
            return Ok(());
        };
        if let Err(error) = revoke(&refresh_token) {
            eprintln!("Failed to revoke the token: {error}");
        }
        Ok(())
    })
    .await
    .map_err(into_text)?
}
