//! Drag of a saved picture from the main window to other apps.
//!
//! @see https://docs.rs/tauri/latest/tauri/webview/struct.WebviewWindow.html#method.with_webview
//! @see https://v2.tauri.app/develop/calling-rust/#accessing-raw-request

use std::{error::Error, sync::mpsc};

use objc2::rc::Retained;
use objc2_app_kit::NSView;
use tauri::{
    WebviewWindow,
    ipc::{InvokeBody, Request},
};

use crate::{drag_out, dragged_files, export};

/// Starts a drag of a picture from the page of a window and returns whether it has started.
///
/// - deletes the old files of dragged pictures
/// - writes the picture to a temporary file
/// - starts the drag of the file on the main thread
/// - keeps the file only if an app has accepted it
fn drag(window: &WebviewWindow, body: &InvokeBody) -> Result<bool, Box<dyn Error>> {
    let InvokeBody::Raw(picture) = body else {
        return Err("the picture must be sent as raw bytes".into());
    };
    dragged_files::clean();
    let file = dragged_files::create(&export::get_file_name(), picture)?;
    let (sender, receiver) = mpsc::channel();
    window.with_webview(move |webview| {
        // SAFETY: Tauri passes a valid view that lives as long as its window.
        let page = unsafe { Retained::retain(webview.inner().cast::<NSView>()) };
        let is_started = page.is_some_and(|page| {
            let path = file.path().to_owned();
            let end = move |is_accepted| {
                if is_accepted {
                    file.keep();
                }
            };
            drag_out::start(&page, &path, || {}, end)
        });
        let _ = sender.send(is_started);
    })?;
    Ok(receiver.recv()?)
}

/// Starts a drag of a PNG picture under the pressed mouse button and returns whether it has started.
#[tauri::command(async)]
pub fn drag_picture(window: WebviewWindow, request: Request<'_>) -> Result<bool, String> {
    drag(&window, request.body()).map_err(|error| error.to_string())
}
