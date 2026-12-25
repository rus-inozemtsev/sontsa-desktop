//! Sign-in with the account of plotno through the browser.
//!
//! @see https://github.com/rus-inozemtsev/plotno-desktop#sign-in
//! @see https://docs.rs/tauri/latest/tauri/async_runtime/fn.spawn_blocking.html

use std::{
    fmt::Display,
    fs, io,
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
};

use plotno_desktop::{
    account::{Account, Options},
    error::Error,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, async_runtime};
use tauri_plugin_opener::OpenerExt;

use crate::{LANGUAGE, focus_main_window};

/// Address of the auth API.
const AUTH_URL: &str = match option_env!("SONTSA_AUTH_URL") {
    Some(url) => url,
    None => "https://auth.plotno.by/api/auth",
};

/// Name of the file with the name and the email of the user.
const FILE_NAME: &str = "account.json";

/// Account of the user on this computer. A development build has its own keychain item.
static ACCOUNT: Account = Account::new(Options {
    app: "Sontsa",
    is_dark: false,
    auth_url: AUTH_URL,
    client_id: "sontsa-desktop",
    resource: "https://sontsa.plotno.by",
    keychain_service: if tauri::is_dev() {
        "dev.sontsa.desktop.dev"
    } else {
        "dev.sontsa.desktop"
    },
});

/// Number of changes of the saved profile. The lock also prevents parallel changes of the file.
static REVISION: Mutex<u64> = Mutex::new(0);

/// Name and email of the signed-in user.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Profile {
    name: Option<String>,
    email: String,
}

/// Returns the text of an error.
fn into_text(error: impl Display) -> String {
    error.to_string()
}

/// Text for the user when the sign-in fails.
const SIGN_IN_ERROR: &str = "The sign-in did not work. Try again.";

/// Text for the user when the account cannot be used or left.
const ACCOUNT_ERROR: &str = "The sign-in server did not accept the request. Try again.";

/// Returns the text of an error of the account for the user and logs its description.
fn describe_error(error: Error, text: &str) -> String {
    eprintln!("The request of the account failed: {error}");
    match error {
        Error::Offline => "There is no connection to the sign-in server.".into(),
        _ => text.into(),
    }
}

/// Runs an action on a thread where it can block.
async fn run<T: Send + 'static>(
    action: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    async_runtime::spawn_blocking(action)
        .await
        .map_err(into_text)?
}

/// Returns the path of the file with the profile.
fn file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let folder = app.path().app_config_dir().map_err(into_text)?;
    Ok(folder.join(FILE_NAME))
}

/// Locks the saved profile.
fn lock_profile() -> MutexGuard<'static, u64> {
    REVISION.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Writes the profile to the file.
fn store(app: &AppHandle, profile: &Profile) -> Result<(), String> {
    let path = file_path(app)?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(into_text)?;
    }
    let content = serde_json::to_vec_pretty(profile).map_err(into_text)?;
    fs::write(path, content).map_err(into_text)
}

/// Reads the profile from the file, or returns nothing if there is no file.
fn read(app: &AppHandle) -> Result<Option<Profile>, String> {
    match fs::read(file_path(app)?) {
        Ok(content) => serde_json::from_slice(&content)
            .map(Some)
            .map_err(into_text),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(into_text(error)),
    }
}

/// Deletes the file with the profile.
fn delete(app: &AppHandle) -> Result<(), String> {
    match fs::remove_file(file_path(app)?) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => Err(into_text(error)),
        _ => Ok(()),
    }
}

/// Deletes the profile from this computer.
fn forget(app: &AppHandle) -> Result<(), String> {
    let mut revision = lock_profile();
    *revision += 1;
    delete(app)
}

/// Requests and saves the profile of the user who has just signed in.
///
/// - repeats the request once after a failure
/// - signs the user out and deletes the previous profile if there is no new one
fn load_profile(app: &AppHandle) -> Result<Profile, String> {
    let result = ACCOUNT
        .request_profile()
        .or_else(|_| ACCOUNT.request_profile())
        .map_err(|error| describe_error(error, SIGN_IN_ERROR))
        .and_then(|profile| {
            let mut revision = lock_profile();
            *revision += 1;
            store(app, &profile).map(|()| profile)
        });
    if result.is_err()
        && let Err(error) = ACCOUNT
            .sign_out()
            .map_err(into_text)
            .and_then(|()| forget(app))
    {
        eprintln!("Failed to sign out: {error}");
    }
    result
}

/// Returns the saved profile, or nothing if the user is not signed in.
#[tauri::command]
pub fn get_account(app: AppHandle) -> Result<Option<Profile>, String> {
    read(&app)
}

/// Requests the profile again and returns the saved one.
///
/// - replaces the saved profile, unless the user has signed in or out during the request
/// - deletes the profile and returns nothing if the user is not signed in any more
/// - keeps the profile after any other failure and logs it
#[tauri::command]
pub async fn refresh_account(app: AppHandle) -> Result<Option<Profile>, String> {
    run(move || {
        let started_at = *lock_profile();
        let result = ACCOUNT.request_profile::<Profile>();
        let mut revision = lock_profile();
        if *revision == started_at {
            match result {
                Ok(profile) => store(&app, &profile)?,
                Err(Error::SignedOut) => {
                    *revision += 1;
                    delete(&app)?;
                }
                Err(error) => eprintln!("Failed to refresh the profile: {error}"),
            }
        }
        read(&app)
    })
    .await
}

/// Signs the user in through the browser.
///
/// - opens the sign-in page and waits for the end of the sign-in
/// - requests and saves the profile and shows the window
/// - returns nothing if the user declined or a newer attempt has started
#[tauri::command]
pub async fn sign_in(app: AppHandle) -> Result<Option<Profile>, String> {
    run(move || {
        let result = ACCOUNT.sign_in(LANGUAGE, |page| {
            app.opener()
                .open_url(page, None::<&str>)
                .map_err(Error::other)
        });
        match result {
            Err(Error::SignInCancelled) => return Ok(None),
            result => result.map_err(|error| describe_error(error, SIGN_IN_ERROR))?,
        }
        let profile = load_profile(&app)?;
        focus_main_window(&app);
        Ok(Some(profile))
    })
    .await
}

/// Returns an access token for the API of the site.
///
/// - replaces the current token if a new one is requested
/// - deletes the profile and returns nothing if the user is not signed in any more
#[tauri::command]
pub async fn get_access_token(app: AppHandle, is_renewed: bool) -> Result<Option<String>, String> {
    run(move || {
        let mut result = ACCOUNT.access_token();
        if is_renewed && let Ok(rejected) = &result {
            ACCOUNT.expire_access_token(rejected);
            result = ACCOUNT.access_token();
        }
        match result {
            Err(Error::SignedOut) => forget(&app).map(|()| None),
            result => result
                .map(Some)
                .map_err(|error| describe_error(error, ACCOUNT_ERROR)),
        }
    })
    .await
}

/// Signs the user out and deletes the profile.
#[tauri::command]
pub async fn sign_out(app: AppHandle) -> Result<(), String> {
    run(move || {
        ACCOUNT
            .sign_out()
            .map_err(|error| describe_error(error, ACCOUNT_ERROR))?;
        forget(&app)
    })
    .await
}
