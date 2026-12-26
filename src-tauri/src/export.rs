//! @see https://v2.tauri.app/develop/calling-rust/
//! @see https://docs.rs/chrono/latest/chrono/format/strftime/index.html
//! @see https://docs.rs/tauri-plugin-dialog/latest/tauri_plugin_dialog/struct.FileDialogBuilder.html

use std::error::Error;

use chrono::Local;
use tauri::{
    WebviewWindow,
    ipc::{InvokeBody, Request},
};
use tauri_plugin_dialog::DialogExt;

/// Format of the name of a file with a picture.
const FILE_NAME_FORMAT: &str = "sontsa-screenshot-%Y-%m-%d-%H-%M-%S.png";

/// Returns the name of a file for a picture that leaves the app now.
pub fn get_file_name() -> String {
    Local::now().format(FILE_NAME_FORMAT).to_string()
}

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
        .set_file_name(get_file_name())
        .blocking_save_file();
    if let Some(file) = file {
        std::fs::write(file.into_path()?, picture)?;
    }
    Ok(())
}

/// Saves a PNG picture and returns a text of the error if it fails.
#[tauri::command(async)]
pub fn save_png(window: WebviewWindow, request: Request<'_>) -> Result<(), String> {
    save(&window, request.body()).map_err(|error| error.to_string())
}
