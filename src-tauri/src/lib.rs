//! @see https://v2.tauri.app/develop/calling-frontend/
//! @see https://github.com/rus-inozemtsev/plotno-desktop
//! @see https://v2.tauri.app/plugin/autostart/
//! @see https://github.com/rus-inozemtsev/plotno-updater#use
//! @see https://v2.tauri.app/plugin/window-state/
//! @see https://docs.rs/tauri/latest/tauri/enum.RunEvent.html
//! @see https://docs.rs/tauri/latest/tauri/struct.AppHandle.html#method.restart
//! @see https://docs.rs/tauri/latest/tauri/webview/struct.WebviewWindow.html
//! @see https://docs.rs/tauri/latest/tauri/webview/struct.WebviewWindowBuilder.html#method.from_config
//! @see https://docs.rs/tauri/latest/tauri/process/fn.current_binary.html
//! @see https://ss64.com/mac/open.html

#[cfg(desktop)]
mod account;
#[cfg(target_os = "macos")]
mod capture_dialog;
mod chat;
mod clipboard;
#[cfg(target_os = "macos")]
mod drag_out;
#[cfg(target_os = "macos")]
mod dragged_files;
mod export;
mod files;
#[cfg(target_os = "macos")]
mod help;
#[cfg(target_os = "macos")]
mod native_host;
#[cfg(target_os = "macos")]
mod opened;
mod scheme;
#[cfg(target_os = "macos")]
mod screen_access;
#[cfg(target_os = "macos")]
mod screenshot;
#[cfg(target_os = "macos")]
mod scroll_capture;
#[cfg(target_os = "macos")]
mod scroll_strip;
#[cfg(desktop)]
mod settings;
mod snapshots;
#[cfg(target_os = "macos")]
mod stitch;
#[cfg(target_os = "macos")]
mod tray;
#[cfg(target_os = "macos")]
mod window_picker;
#[cfg(target_os = "macos")]
mod window_stream;
#[cfg(target_os = "macos")]
mod windows;

#[cfg(target_os = "macos")]
use plotno_desktop::installer;
#[cfg(desktop)]
use plotno_desktop::shortcuts;
#[cfg(desktop)]
use tauri::{AppHandle, Manager, RunEvent, WebviewWindowBuilder};
#[cfg(desktop)]
use tauri_plugin_autostart::MacosLauncher;
#[cfg(desktop)]
use tauri_plugin_window_state::StateFlags;

/// Language of the interface.
#[cfg(desktop)]
const LANGUAGE: &str = "en";

/// Settings of the updates.
#[cfg(desktop)]
const UPDATES: plotno_updater::Options = plotno_updater::Options {
    windows: &[MAIN_WINDOW],
    language: || LANGUAGE,
    show_window: focus_main_window,
    website: None,
};

/// Label of the main window.
#[cfg(desktop)]
const MAIN_WINDOW: &str = "main";

/// Label of the window with the dialog that follows a screenshot.
#[cfg(desktop)]
const CAPTURE_WINDOW: &str = "capture";

/// Selects the properties of the window that the app remembers.
#[cfg(desktop)]
fn get_saved_state() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

/// Handles the events of the app.
///
/// - on macOS — hides a window instead of closing it
/// - on macOS — shows the main window when the user clicks the app icon in the Dock
/// - on macOS — passes the opened pictures to the editor
#[cfg(desktop)]
fn handle_event(app: &AppHandle, event: RunEvent) {
    #[cfg(target_os = "macos")]
    match event {
        RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::CloseRequested { api, .. },
            ..
        } => {
            api.prevent_close();
            if let Some(window) = app.get_webview_window(&label)
                && let Err(error) = window.hide()
            {
                eprintln!("Failed to hide the window: {error}");
            }
        }
        RunEvent::Reopen { .. } => focus_main_window(app),
        RunEvent::Opened { urls } => opened::receive(app, urls),
        _ => {}
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, event);
}

/// Creates the hidden windows from the settings of the app.
///
/// - runs when the data that the commands of the windows read is ready
/// - creates the window with the dialog about a screenshot only on macOS
#[cfg(desktop)]
fn create_windows(app: &AppHandle) -> tauri::Result<()> {
    for config in &app.config().app.windows {
        if config.label == CAPTURE_WINDOW && !cfg!(target_os = "macos") {
            continue;
        }
        WebviewWindowBuilder::from_config(app, config)?.build()?;
    }
    Ok(())
}

/// Brings the main window to the front.
///
/// - restores the window if it is minimized
/// - shows the window if it is hidden
/// - gives the window keyboard focus
#[cfg(desktop)]
fn focus_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN_WINDOW) else {
        return;
    };
    let result = window
        .unminimize()
        .and_then(|_| window.show())
        .and_then(|_| window.set_focus());
    if let Err(error) = result {
        eprintln!("Failed to focus the main window: {error}");
    }
}

/// Marks the restart that follows the installation of a new version.
#[cfg(desktop)]
#[tauri::command]
fn mark_restart(app: AppHandle) {
    settings::mark_restart(&app);
}

/// Brings the app to the front while another app is active.
///
/// - does nothing while the window is hidden
/// - finds the bundle of the app
/// - asks the system to open the bundle, which activates the running app
/// - returns a text of the error if it fails
#[cfg(target_os = "macos")]
#[tauri::command]
fn activate(app: AppHandle) -> Result<(), String> {
    let is_visible = app
        .get_webview_window(MAIN_WINDOW)
        .is_some_and(|window| window.is_visible().unwrap_or(false));
    if !is_visible {
        return Ok(());
    }
    let binary = tauri::process::current_binary(&app.env()).map_err(|error| error.to_string())?;
    let bundle = binary
        .ancestors()
        .find(|path| path.extension().is_some_and(|extension| extension == "app"))
        .ok_or("the app has no bundle")?;
    std::process::Command::new("/usr/bin/open")
        .arg("-a")
        .arg(bundle)
        .status()
        .map_err(|error| error.to_string())?;
    Ok(())
}

/// Brings the main window to the front.
#[cfg(not(target_os = "macos"))]
#[tauri::command]
fn activate(app: AppHandle) {
    focus_main_window(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    if native_host::is_requested() {
        if let Err(error) = native_host::run() {
            eprintln!("Failed to answer the browser: {error}");
            std::process::exit(1);
        }
        return;
    }
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = plotno_updater::attach(builder, UPDATES).plugin(
        tauri_plugin_window_state::Builder::new()
            .with_state_flags(get_saved_state())
            .with_denylist(&[CAPTURE_WINDOW])
            .build(),
    );
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(help::build_menu)
        .manage(opened::OpenedPictures::default());
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(chat::ChatState::default())
        .invoke_handler(tauri::generate_handler![
            #[cfg(desktop)]
            account::get_access_token,
            #[cfg(desktop)]
            account::get_account,
            #[cfg(desktop)]
            account::refresh_account,
            #[cfg(desktop)]
            account::sign_in,
            #[cfg(desktop)]
            account::sign_out,
            activate,
            #[cfg(target_os = "macos")]
            capture_dialog::close_capture,
            #[cfg(target_os = "macos")]
            capture_dialog::copy_capture,
            #[cfg(target_os = "macos")]
            capture_dialog::drag_capture,
            #[cfg(target_os = "macos")]
            capture_dialog::open_capture,
            #[cfg(target_os = "macos")]
            capture_dialog::read_capture,
            #[cfg(target_os = "macos")]
            capture_dialog::get_scroll_result,
            #[cfg(target_os = "macos")]
            capture_dialog::show_capture,
            chat::is_chat_available,
            chat::is_chat_signed_in,
            chat::send_chat_message,
            chat::sign_in_to_chat,
            chat::start_chat,
            chat::stop_chat,
            clipboard::copy_png,
            export::save_png,
            #[cfg(desktop)]
            mark_restart,
            #[cfg(target_os = "macos")]
            opened::take_opened_pictures,
            scheme::is_scheme_supported,
            scheme::open_app,
            #[cfg(target_os = "macos")]
            scroll_capture::cancel_scroll_capture,
            #[cfg(target_os = "macos")]
            scroll_capture::finish_scroll_capture,
            #[cfg(target_os = "macos")]
            scroll_strip::show_scroll_strip,
            #[cfg(desktop)]
            settings::get_settings,
            #[cfg(desktop)]
            settings::set_launch_at_login,
            #[cfg(desktop)]
            settings::set_shortcut,
            snapshots::clean_snapshots,
            snapshots::create_snapshot,
            snapshots::delete_snapshot,
            snapshots::get_snapshot_retention,
            snapshots::list_snapshots,
            snapshots::purge_snapshots,
            snapshots::read_snapshot,
            snapshots::read_snapshot_image,
            snapshots::restore_snapshot,
            snapshots::save_snapshot,
            snapshots::save_snapshot_image,
            snapshots::save_snapshot_thumbnail,
            snapshots::set_snapshot_link,
            snapshots::set_snapshot_pinned,
            snapshots::set_snapshot_retention
        ])
        .setup(|_app| {
            snapshots::start(_app.handle());
            #[cfg(desktop)]
            {
                let app = _app.handle();
                #[cfg(target_os = "macos")]
                if installer::move_to_applications(app, LANGUAGE) {
                    std::process::exit(0);
                }
                app.plugin(tauri_plugin_autostart::init(
                    MacosLauncher::LaunchAgent,
                    Some(vec![settings::LOGIN_ARGUMENT]),
                ))?;
                shortcuts::start(app, &settings::SHORTCUTS)?;
                #[cfg(target_os = "macos")]
                if let Err(error) = native_host::register() {
                    eprintln!("Failed to register the app in Chrome: {error}");
                }
                #[cfg(target_os = "macos")]
                tray::create(app)?;
                create_windows(app)?;
                #[cfg(target_os = "macos")]
                capture_dialog::create(app)?;
                if !settings::is_hidden_start(app) {
                    focus_main_window(app);
                    #[cfg(target_os = "macos")]
                    installer::offer_removal(app, LANGUAGE);
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(desktop)]
            handle_event(_app, _event);
        });
}
