//! Sign-in with the account of plotno through the browser.
//!
//! @see https://github.com/rus-inozemtsev/plotno-desktop#sign-in
//! @see https://docs.rs/tauri/latest/tauri/async_runtime/fn.spawn_blocking.html
//! @see https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Schemes/data

use std::{
    fmt::Display,
    fs, io,
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
};

use base64::{Engine, prelude::BASE64_STANDARD};
use plotno_desktop::{
    account::{Account, Options},
    error::Error,
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, async_runtime};
use tauri_plugin_opener::OpenerExt;

use crate::{LANGUAGE, files::write_file, focus_main_window};

/// Address of the auth API.
const AUTH_URL: &str = match option_env!("SONTSA_AUTH_URL") {
    Some(url) => url,
    None => "https://account.plotno.by/api/auth",
};

/// Name of the file with the profile of the user.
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

/// Description of the user from the auth service.
#[derive(Deserialize)]
struct Description {
    name: Option<String>,
    email: String,
    /// Address of the avatar.
    picture: Option<String>,
}

/// Signed-in user as the app keeps them.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Profile {
    name: Option<String>,
    email: String,
    #[serde(flatten)]
    avatar: Option<Avatar>,
}

/// Downloaded avatar.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Avatar {
    /// Address from which the avatar was downloaded.
    #[serde(rename = "pictureAddress")]
    address: String,
    /// Avatar as a data URL.
    picture: String,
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
    write_file(&path, &content).map_err(into_text)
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

/// Makes a profile from the description of the user.
///
/// - keeps the saved avatar if its address has not changed
/// - otherwise downloads the avatar
/// - keeps the saved avatar if the download fails, and logs the failure
fn build_profile(
    description: Description,
    saved: Option<Avatar>,
    download: impl FnOnce(&str) -> Result<Option<Vec<u8>>, Error>,
) -> Profile {
    let avatar = description.picture.and_then(|address| {
        if saved
            .as_ref()
            .is_some_and(|avatar| avatar.address == address)
        {
            return saved;
        }
        match download(&address) {
            Ok(content) => content.map(|content| Avatar {
                address,
                picture: format!("data:image/webp;base64,{}", BASE64_STANDARD.encode(content)),
            }),
            Err(error) => {
                eprintln!("Failed to download the avatar: {error}");
                saved
            }
        }
    });
    Profile {
        name: description.name,
        email: description.email,
        avatar,
    }
}

/// Requests the profile of the user with the avatar.
fn request_profile(saved: Option<Avatar>) -> Result<Profile, Error> {
    let description = ACCOUNT.request_profile()?;
    Ok(build_profile(description, saved, |address| {
        ACCOUNT.request_avatar(address)
    }))
}

/// Requests and saves the profile of the user who has just signed in.
///
/// - repeats the request once after a failure
/// - signs the user out and deletes the previous profile if there is no new one
fn load_profile(app: &AppHandle) -> Result<Profile, String> {
    let result = request_profile(None)
        .or_else(|_| request_profile(None))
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
        let (started_at, saved) = {
            let revision = lock_profile();
            (*revision, read(&app)?)
        };
        let result = request_profile(saved.and_then(|profile| profile.avatar));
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

#[cfg(test)]
mod tests {
    use super::*;

    /// Creates the description of a user with an address of the avatar.
    fn describe(picture: Option<&str>) -> Description {
        Description {
            name: Some("Ann".into()),
            email: "ann@example.com".into(),
            picture: picture.map(Into::into),
        }
    }

    /// Creates a saved avatar.
    fn save(address: &str) -> Option<Avatar> {
        Some(Avatar {
            address: address.into(),
            picture: "data:image/webp;base64,b2xk".into(),
        })
    }

    #[test]
    fn downloads_a_new_avatar() {
        let profile = build_profile(describe(Some("/2")), save("/1"), |address| {
            assert_eq!(address, "/2");
            Ok(Some(b"new".to_vec()))
        });
        let avatar = profile.avatar.unwrap();
        assert_eq!(avatar.address, "/2");
        assert_eq!(avatar.picture, "data:image/webp;base64,bmV3");
    }

    #[test]
    fn keeps_the_avatar_with_the_same_address() {
        let profile = build_profile(describe(Some("/1")), save("/1"), |_| unreachable!());
        assert_eq!(profile.avatar, save("/1"));
    }

    #[test]
    fn keeps_the_avatar_after_a_failure() {
        let profile = build_profile(describe(Some("/2")), save("/1"), |_| Err(Error::Offline));
        assert_eq!(profile.avatar, save("/1"));
    }

    #[test]
    fn forgets_a_removed_avatar() {
        let removed = build_profile(describe(None), save("/1"), |_| unreachable!());
        assert_eq!(removed.avatar, None);
        let replaced = build_profile(describe(Some("/2")), save("/1"), |_| Ok(None));
        assert_eq!(replaced.avatar, None);
    }

    #[test]
    fn reads_profiles_with_and_without_an_avatar() {
        let old = r#"{"name":"Ann","email":"ann@example.com"}"#;
        let profile: Profile = serde_json::from_str(old).unwrap();
        assert_eq!(profile.avatar, None);
        assert_eq!(serde_json::to_string(&profile).unwrap(), old);
        let profile = Profile {
            avatar: save("/1"),
            ..profile
        };
        let text = serde_json::to_string(&profile).unwrap();
        assert!(text.contains(r#""picture":"data:image/webp;base64,b2xk""#));
        assert_eq!(serde_json::from_str::<Profile>(&text).unwrap(), profile);
    }
}
