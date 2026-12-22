//! @see https://v2.tauri.app/develop/calling-rust/
//! @see https://v2.tauri.app/plugin/clipboard/

use std::error::Error;

use tauri::{
    AppHandle,
    image::Image,
    ipc::{InvokeBody, Request},
};
use tauri_plugin_clipboard_manager::ClipboardExt;

/// Decodes a PNG picture and writes it to the clipboard.
fn copy(app: &AppHandle, body: &InvokeBody) -> Result<(), Box<dyn Error>> {
    let InvokeBody::Raw(picture) = body else {
        return Err("the picture must be sent as raw bytes".into());
    };
    app.clipboard().write_image(&Image::from_bytes(picture)?)?;
    Ok(())
}

/// Copies a PNG picture to the clipboard and returns a text of the error if it fails.
#[tauri::command(async)]
pub fn copy_png(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    copy(&app, request.body()).map_err(|error| error.to_string())
}
