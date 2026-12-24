//! @see https://docs.rs/core-graphics/latest/core_graphics/access/struct.ScreenCaptureAccess.html
//! @see https://docs.rs/tauri-plugin-dialog/latest/tauri_plugin_dialog/struct.MessageDialogBuilder.html
//! @see https://ss64.com/mac/tccutil.html

use std::{error::Error, process::Command, sync::Mutex};

use core_graphics::access::ScreenCaptureAccess;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};

use crate::screenshot;

/// Whether the app has requested the permission since its start. Locked while a dialog is open.
static REQUESTED: Mutex<bool> = Mutex::new(false);

/// Checks the screen recording permission and helps the user to grant it.
///
/// - returns true if the permission is granted
/// - returns false if a dialog about the permission is already open
/// - offers to request the permission, or to restart the app if it has already been requested
/// - returns false
pub fn ensure(app: &AppHandle) -> Result<bool, Box<dyn Error>> {
    if ScreenCaptureAccess.preflight() {
        return Ok(true);
    }
    let Ok(mut requested) = REQUESTED.try_lock() else {
        return Ok(false);
    };

    crate::focus_main_window(app);
    if *requested {
        if ask(
            app,
            "Restart Sontsa to take screenshots",
            "If you allowed Sontsa to record the screen, restart it to apply the permission. Save your picture first.",
            "Restart",
        ) {
            crate::settings::restart(app);
        }
    } else if ask(
        app,
        "Allow screen recording",
        "You are about to see a system message: macOS will ask you to turn on screen recording for Sontsa. It is needed to take screenshots.\n\nThis is safe. Other apps that work with your screen, such as Zoom and Loom, ask for the same permission.\n\nAfter you turn it on, restart Sontsa.",
        "Continue",
    ) {
        request(app)?;
        *requested = true;
    }
    Ok(false)
}

/// Shows a dialog with an action button and a cancel button.
///
/// - attaches the dialog to the main window
/// - waits for the answer
/// - returns true if the user clicks the action button
fn ask(app: &AppHandle, title: &str, message: &str, action: &str) -> bool {
    let mut dialog =
        app.dialog()
            .message(message)
            .title(title)
            .buttons(MessageDialogButtons::OkCancelCustom(
                action.into(),
                "Cancel".into(),
            ));
    if let Some(window) = app.get_webview_window("main") {
        dialog = dialog.parent(&window);
    }
    dialog.blocking_show()
}

/// Requests the screen recording permission again.
///
/// - deletes the saved decision about this app
/// - starts a capture, for which the system shows its permission window
fn request(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    Command::new("/usr/bin/tccutil")
        .args(["reset", "ScreenCapture", &app.config().identifier])
        .status()?;
    screenshot::capture(&["-x"])?;
    Ok(())
}
