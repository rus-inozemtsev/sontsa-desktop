//! @see https://v2.tauri.app/develop/calling-rust/
//! @see https://docs.rs/chrono/latest/chrono/format/strftime/index.html
//! @see https://docs.rs/tauri-plugin-dialog/latest/tauri_plugin_dialog/struct.FileDialogBuilder.html

use std::error::Error;

use chrono::Local;
use tauri::{
    WebviewWindow,
    ipc::{InvokeBody, Request},
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

/// Format of the file name that the save dialog suggests.
const FILE_NAME_FORMAT: &str = "sontsa-screenshot-%Y-%m-%d-%H-%M-%S.png";

/// Writes a picture to the file that the user selects.
///
/// - opens the system save dialog
/// - writes the picture to the selected file
/// - does nothing if the user cancels the dialog
fn save(window: &WebviewWindow, body: &InvokeBody) -> Result<(), Box<dyn Error>> {
    let InvokeBody::Raw(picture) = body else {
        return Err("the picture must be sent as raw bytes".into());
    };
    let file = window
        .dialog()
        .file()
        .set_parent(window)
        .add_filter("PNG", &["png"])
        .set_file_name(Local::now().format(FILE_NAME_FORMAT).to_string())
        .blocking_save_file();
    if let Some(file) = file {
        std::fs::write(file.into_path()?, picture)?;
    }
    Ok(())
}

/// Saves a PNG picture and shows a message if it fails.
#[tauri::command(async)]
pub fn save_png(window: WebviewWindow, request: Request<'_>) {
    if let Err(error) = save(&window, request.body()) {
        window
            .dialog()
            .message(error.to_string())
            .title("Failed to save the picture")
            .kind(MessageDialogKind::Error)
            .parent(&window)
            .blocking_show();
    }
}
