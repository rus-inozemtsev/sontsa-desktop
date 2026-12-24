//! @see https://v2.tauri.app/develop/calling-frontend/
//! @see https://v2.tauri.app/plugin/global-shortcut/
//! @see https://v2.tauri.app/plugin/updater/
//! @see https://v2.tauri.app/plugin/window-state/
//! @see https://docs.rs/tauri/latest/tauri/enum.RunEvent.html
//! @see https://docs.rs/tauri/latest/tauri/struct.AppHandle.html#method.restart
//! @see https://docs.rs/tauri/latest/tauri/webview/struct.WebviewWindow.html
//! @see https://docs.rs/tauri/latest/tauri/process/fn.current_binary.html
//! @see https://ss64.com/mac/open.html

mod chat;
mod clipboard;
mod export;
mod scheme;
#[cfg(target_os = "macos")]
mod screen_access;
#[cfg(target_os = "macos")]
mod screenshot;
#[cfg(target_os = "macos")]
mod tray;

#[cfg(desktop)]
use tauri::{AppHandle, Manager, PhysicalSize, RunEvent};
#[cfg(desktop)]
use tauri_plugin_global_shortcut::{
    Builder, Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
};
#[cfg(desktop)]
use tauri_plugin_window_state::{AppHandleExt, StateFlags, WindowExt};

/// Modifier keys shared by all global shortcuts.
#[cfg(desktop)]
const BASE_MODIFIERS: Modifiers = Modifiers::CONTROL
    .union(Modifiers::ALT)
    .union(Modifiers::SUPER);

/// Key of the global shortcut that brings the main window to the front.
#[cfg(desktop)]
const WINDOW_KEY: Code = Code::Space;

/// Event that delivers a new screenshot to the editor as a data URL.
#[cfg(target_os = "macos")]
const SCREENSHOT_EVENT: &str = "screenshot-captured";

/// Gives the main window the proportions of the monitor on which it is opened.
///
/// - finds the monitor that contains the window
/// - keeps the window width and calculates the height from the monitor proportions
/// - resizes the window
#[cfg(desktop)]
fn match_monitor_proportions(app: &AppHandle) -> tauri::Result<()> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let Some(monitor) = window.current_monitor()? else {
        return Ok(());
    };
    let PhysicalSize { width, .. } = window.inner_size()?;
    let height = width * monitor.size().height / monitor.size().width;
    window.set_size(PhysicalSize::new(width, height))
}

/// Places the main window.
///
/// - restores the saved size and position
/// - if nothing is saved — gives the window the proportions of the monitor
#[cfg(desktop)]
fn place_main_window(app: &AppHandle) -> tauri::Result<()> {
    let is_saved = app.path().app_config_dir()?.join(app.filename()).exists();
    if !is_saved {
        return match_monitor_proportions(app);
    }
    if let Some(window) = app.get_webview_window("main") {
        window.restore_state(get_saved_state())?;
    }
    Ok(())
}

/// Selects the properties of the window that the app remembers.
#[cfg(desktop)]
fn get_saved_state() -> StateFlags {
    StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED
}

/// Handles the events of the app.
///
/// - on macOS — hides a window instead of closing it
/// - on macOS — shows the main window when the user clicks the app icon in the Dock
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
        _ => {}
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, event);
}

/// Brings the main window to the front.
///
/// - restores the window if it is minimized
/// - shows the window if it is hidden
/// - gives the window keyboard focus
#[cfg(desktop)]
fn focus_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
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

/// Sends a new screenshot to the editor.
///
/// - checks the screen recording permission on a background thread
/// - runs the capture function if the permission is granted
/// - if there is an image — emits the screenshot event and brings the main window to the front
/// - logs an error if a step fails
#[cfg(target_os = "macos")]
fn send_screenshot(app: &AppHandle, capture: screenshot::Capture) {
    use tauri::Emitter;

    let app = app.clone();
    std::thread::spawn(move || {
        let send = || -> Result<(), Box<dyn std::error::Error>> {
            if !screen_access::ensure(&app)? {
                return Ok(());
            }
            if let Some(image) = capture()? {
                app.emit(SCREENSHOT_EVENT, image)?;
                focus_main_window(&app);
            }
            Ok(())
        };
        if let Err(error) = send() {
            eprintln!("Failed to take a screenshot: {error}");
        }
    });
}

/// Builds a global shortcut from the base modifiers and a key.
#[cfg(desktop)]
fn get_shortcut(key: Code) -> Shortcut {
    Shortcut::new(Some(BASE_MODIFIERS), key)
}

/// Registers a global shortcut made of the base modifiers and a key.
///
/// - binds the key press event to the action
/// - logs a warning if the shortcut cannot be registered
#[cfg(desktop)]
fn register_shortcut(
    app: &AppHandle,
    key: Code,
    action: impl Fn(&AppHandle) + Send + Sync + 'static,
) {
    let shortcut = get_shortcut(key);
    let registration = app
        .global_shortcut()
        .on_shortcut(shortcut, move |app, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                action(app);
            }
        });
    if let Err(error) = registration {
        eprintln!("Global shortcut {shortcut} is not available: {error}");
    }
}

/// Restarts the app.
#[tauri::command]
fn restart(app: tauri::AppHandle) {
    app.restart();
}

/// Brings the app to the front while another app is active.
///
/// - finds the bundle of the app
/// - asks the system to open the bundle, which activates the running app
/// - returns a text of the error if it fails
#[cfg(target_os = "macos")]
#[tauri::command]
fn activate(app: AppHandle) -> Result<(), String> {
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
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(chat::ChatState::default())
        .invoke_handler(tauri::generate_handler![
            activate,
            chat::is_chat_available,
            chat::is_chat_signed_in,
            chat::send_chat_message,
            chat::sign_in_to_chat,
            chat::start_chat,
            chat::stop_chat,
            clipboard::copy_png,
            export::save_png,
            restart,
            scheme::is_scheme_supported,
            scheme::open_app
        ])
        .setup(|_app| {
            #[cfg(desktop)]
            {
                let app = _app.handle();
                app.plugin(
                    tauri_plugin_window_state::Builder::new()
                        .with_state_flags(get_saved_state())
                        .build(),
                )?;
                place_main_window(app)?;
                app.plugin(Builder::new().build())?;
                app.plugin(tauri_plugin_updater::Builder::new().build())?;
                register_shortcut(app, WINDOW_KEY, focus_main_window);
                #[cfg(target_os = "macos")]
                {
                    for mode in &screenshot::MODES {
                        register_shortcut(app, mode.key, |app| send_screenshot(app, mode.capture));
                    }
                    tray::create(app)?;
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
