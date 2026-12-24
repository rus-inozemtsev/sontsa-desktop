//! @see https://v2.tauri.app/plugin/global-shortcut/
//! @see https://v2.tauri.app/plugin/autostart/
//! @see https://docs.rs/tauri/latest/tauri/path/struct.PathResolver.html#method.app_config_dir

use std::{collections::BTreeMap, fs, path::PathBuf, sync::Mutex};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::focus_main_window;
#[cfg(target_os = "macos")]
use crate::{screenshot, send_screenshot, tray};

/// Argument with which the system starts the app at login.
pub const LOGIN_ARGUMENT: &str = "--login";

/// Id of the action that shows the main window.
pub const SHOW_ACTION: &str = "show";

/// Event that asks the interface to open the settings.
const SETTINGS_EVENT: &str = "settings-requested";

/// Name of the file with the shortcuts that the user has changed.
const FILE_NAME: &str = "shortcuts.json";

/// Smallest number of modifier keys in a shortcut.
const MIN_MODIFIERS: usize = 2;

/// Modifier keys that a shortcut can contain.
const MODIFIERS: [Modifiers; 4] = [
    Modifiers::CONTROL,
    Modifiers::ALT,
    Modifiers::SHIFT,
    Modifiers::SUPER,
];

/// Modifier keys of the default shortcuts.
const BASE_MODIFIERS: Modifiers = Modifiers::CONTROL
    .union(Modifiers::ALT)
    .union(Modifiers::SUPER);

/// Name of the file that marks a restart requested by the user.
const RESTART_FILE: &str = "restarted";

/// Shortcuts by the ids of their actions.
type Shortcuts = BTreeMap<String, Shortcut>;

/// Current global shortcuts.
struct CurrentShortcuts(Mutex<Shortcuts>);

/// Settings for the interface.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    shortcuts: BTreeMap<String, String>,
    is_launched_at_login: bool,
    version: String,
}

/// Returns the shortcuts that are used until the user changes them.
fn default_shortcuts() -> Shortcuts {
    let mut keys = vec![(SHOW_ACTION, Code::Space)];
    #[cfg(target_os = "macos")]
    keys.extend(screenshot::MODES.iter().map(|mode| (mode.id, mode.key)));
    keys.into_iter()
        .map(|(id, key)| (id.into(), Shortcut::new(Some(BASE_MODIFIERS), key)))
        .collect()
}

/// Reads a shortcut from its text form.
///
/// - returns nothing if there are too few modifier keys
/// - returns nothing if the key is not a letter, a digit or the space bar
fn parse(text: &str) -> Option<Shortcut> {
    let shortcut: Shortcut = text.parse().ok()?;
    let name = shortcut.key.to_string();
    let is_allowed_key =
        name.starts_with("Key") || name.starts_with("Digit") || shortcut.key == Code::Space;
    let count = MODIFIERS
        .iter()
        .filter(|modifier| shortcut.mods.contains(**modifier))
        .count();
    (count >= MIN_MODIFIERS && is_allowed_key).then_some(shortcut)
}

/// Returns the path of the file with the shortcuts.
fn file_path(app: &AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join(FILE_NAME))
}

/// Reads the saved shortcuts and adds the default ones for the other actions.
fn load(app: &AppHandle) -> Shortcuts {
    let saved: BTreeMap<String, String> = file_path(app)
        .ok()
        .and_then(|path| fs::read(path).ok())
        .and_then(|text| serde_json::from_slice(&text).ok())
        .unwrap_or_default();
    let mut shortcuts = default_shortcuts();
    for (id, shortcut) in &mut shortcuts {
        if let Some(changed) = saved.get(id).and_then(|text| parse(text)) {
            *shortcut = changed;
        }
    }
    shortcuts
}

/// Returns the shortcuts in their text form.
fn to_text(shortcuts: &Shortcuts) -> BTreeMap<String, String> {
    shortcuts
        .iter()
        .map(|(id, shortcut)| (id.clone(), shortcut.to_string()))
        .collect()
}

/// Writes the shortcuts to the file.
fn store(app: &AppHandle, shortcuts: &Shortcuts) -> Result<(), Box<dyn std::error::Error>> {
    let path = file_path(app)?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder)?;
    }
    fs::write(path, serde_json::to_vec_pretty(&to_text(shortcuts))?)?;
    Ok(())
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

/// Runs the action with an id.
fn run(app: &AppHandle, id: &str) {
    if id == SHOW_ACTION {
        focus_main_window(app);
    }
    #[cfg(target_os = "macos")]
    if let Some(mode) = screenshot::MODES.iter().find(|mode| mode.id == id) {
        send_screenshot(app, mode.capture);
    }
}

/// Binds a global shortcut to an action.
fn register(
    app: &AppHandle,
    id: &str,
    shortcut: Shortcut,
) -> Result<(), tauri_plugin_global_shortcut::Error> {
    let id = id.to_owned();
    app.global_shortcut()
        .on_shortcut(shortcut, move |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                run(app, &id);
            }
        })
}

/// Registers the global shortcuts and logs a warning for each one that is not available.
pub fn start(app: &AppHandle) {
    let shortcuts = load(app);
    for (id, shortcut) in &shortcuts {
        if let Err(error) = register(app, id, *shortcut) {
            eprintln!("Global shortcut {shortcut} is not available: {error}");
        }
    }
    app.manage(CurrentShortcuts(Mutex::new(shortcuts)));
}

/// Returns the text form of the shortcut of an action.
#[cfg(target_os = "macos")]
pub fn get_accelerator(app: &AppHandle, id: &str) -> Option<String> {
    let state = app.state::<CurrentShortcuts>();
    let shortcuts = state.0.lock().unwrap();
    shortcuts.get(id).map(ToString::to_string)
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
    let shortcuts = to_text(&app.state::<CurrentShortcuts>().0.lock().unwrap());
    Settings {
        shortcuts,
        is_launched_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        version: app.package_info().version.to_string(),
    }
}

/// Replaces the shortcut of an action.
///
/// - checks the new shortcut
/// - registers it and releases the previous one
/// - saves it and shows it in the menu bar
/// - returns the text of the error if the shortcut is not allowed or is taken
#[tauri::command]
pub fn set_shortcut(app: AppHandle, id: &str, shortcut: &str) -> Result<(), String> {
    let next = parse(shortcut)
        .ok_or("Use at least two of the modifier keys and a letter, a digit or the space bar.")?;
    let state = app.state::<CurrentShortcuts>();
    let mut shortcuts = state.0.lock().unwrap();
    let previous = *shortcuts.get(id).ok_or("There is no such action.")?;
    if previous == next && app.global_shortcut().is_registered(next) {
        return Ok(());
    }
    if shortcuts
        .iter()
        .any(|(other, shortcut)| other != id && *shortcut == next)
    {
        return Err("Sontsa already uses these keys for another action.".into());
    }
    register(&app, id, next).map_err(|_| "Another app already uses these keys.")?;
    if previous != next
        && let Err(error) = app.global_shortcut().unregister(previous)
    {
        eprintln!("Failed to release the shortcut {previous}: {error}");
    }
    shortcuts.insert(id.into(), next);
    let result = store(&app, &shortcuts);
    drop(shortcuts);
    #[cfg(target_os = "macos")]
    tray::refresh(&app);
    result.map_err(|error| error.to_string())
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_only_safe_shortcuts() {
        assert!(parse("Shift+Super+Digit5").is_some());
        assert!(parse("Control+Alt+Space").is_some());
        assert!(parse("Super+KeyC").is_none());
        assert!(parse("Control+Alt+Escape").is_none());
        for shortcut in default_shortcuts().into_values() {
            assert_eq!(parse(&shortcut.to_string()), Some(shortcut));
        }
    }
}
