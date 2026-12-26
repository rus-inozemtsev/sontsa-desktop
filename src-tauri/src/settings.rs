//! @see https://github.com/rus-inozemtsev/plotno-desktop#global-shortcuts
//! @see https://v2.tauri.app/plugin/autostart/
//! @see https://docs.rs/tauri/latest/tauri/path/struct.PathResolver.html#method.app_config_dir

use std::{fs, sync::LazyLock};

use plotno_desktop::shortcuts::{self, Action, Error, Options, Storage, Texts};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt;

use crate::focus_main_window;
#[cfg(target_os = "macos")]
use crate::{screenshot, tray};

/// Argument with which the system starts the app at login.
pub const LOGIN_ARGUMENT: &str = "--login";

/// Id of the action that shows the main window.
pub const SHOW_ACTION: &str = "show";

/// Event that asks the interface to open the settings.
const SETTINGS_EVENT: &str = "settings-requested";

/// Name of the file that marks a restart requested by the user.
const RESTART_FILE: &str = "restarted";

/// Actions with a global shortcut.
static ACTIONS: LazyLock<Vec<Action>> = LazyLock::new(|| {
    let show = Action {
        id: SHOW_ACTION,
        key: "Space",
        run: focus_main_window,
    };
    #[cfg(target_os = "macos")]
    let modes = screenshot::modes().map(|mode| Action {
        id: mode.id,
        key: mode.key,
        run: mode.run,
    });
    #[cfg(not(target_os = "macos"))]
    let modes = [];
    [show].into_iter().chain(modes).collect()
});

/// Settings of the global shortcuts.
pub static SHORTCUTS: LazyLock<Options> = LazyLock::new(|| Options {
    actions: &ACTIONS,
    storage: Storage::File("shortcuts.json"),
    is_space_allowed: true,
    is_control_or_option_required: false,
});

/// Settings for the interface.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    /// Ids of the actions that the system supports.
    actions: Vec<&'static str>,
    shortcuts: Texts,
    is_launched_at_login: bool,
    version: String,
}

/// Leaves a mark of a restart, so that the new process shows the window.
pub fn mark_restart(app: &AppHandle) {
    let result = app.path().app_config_dir().map(|folder| {
        fs::create_dir_all(&folder).and_then(|_| fs::write(folder.join(RESTART_FILE), []))
    });
    if !matches!(result, Ok(Ok(()))) {
        eprintln!("Failed to mark the restart: {result:?}");
    }
}

/// Restarts the app and shows its window again.
#[cfg(target_os = "macos")]
pub fn restart(app: &AppHandle) {
    mark_restart(app);
    app.restart();
}

/// Tells whether the app has to start without its window.
///
/// - removes the mark of a restart
/// - returns true if the system started the app at login and there was no mark
/// - returns false on the systems where the app has no icon outside its window
pub fn is_hidden_start(app: &AppHandle) -> bool {
    let is_restarted = app
        .path()
        .app_config_dir()
        .is_ok_and(|folder| fs::remove_file(folder.join(RESTART_FILE)).is_ok());
    cfg!(target_os = "macos")
        && !is_restarted
        && std::env::args().any(|argument| argument == LOGIN_ARGUMENT)
}

/// Shows the main window and asks it to open the settings.
#[cfg(target_os = "macos")]
pub fn open(app: &AppHandle) {
    focus_main_window(app);
    if let Err(error) = app.emit(SETTINGS_EVENT, ()) {
        eprintln!("Failed to open the settings: {error}");
    }
}

/// Returns the settings.
#[tauri::command]
pub fn get_settings(app: AppHandle) -> Settings {
    Settings {
        actions: ACTIONS.iter().map(|action| action.id).collect(),
        shortcuts: shortcuts::texts(&app),
        is_launched_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        version: app.package_info().version.to_string(),
    }
}

/// Replaces the shortcut of an action.
///
/// - registers and saves the shortcut
/// - shows it in the menu bar
/// - returns the text of the error if it fails
#[tauri::command]
pub fn set_shortcut(app: AppHandle, id: &str, shortcut: &str) -> Result<(), String> {
    shortcuts::change(&app, id, shortcut).map_err(|error| match error {
        Error::NotAllowed => {
            "Use at least two of the modifier keys and a letter, a digit or the space bar.".into()
        }
        Error::Taken => "Another app already uses these keys.".into(),
        Error::UsedByAction => "Sontsa already uses these keys for another action.".into(),
        Error::Failed(details) => details,
    })?;
    #[cfg(target_os = "macos")]
    tray::refresh(&app);
    Ok(())
}

/// Turns the launch at login on or off.
#[tauri::command]
pub fn set_launch_at_login(app: AppHandle, is_enabled: bool) -> Result<(), String> {
    let launcher = app.autolaunch();
    if is_enabled {
        launcher.enable()
    } else {
        launcher.disable()
    }
    .map_err(|error| error.to_string())
}
