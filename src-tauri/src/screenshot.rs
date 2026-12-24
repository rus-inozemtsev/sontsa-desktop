//! @see https://docs.rs/core-graphics/latest/core_graphics/display/struct.CGDisplay.html
//! @see https://ss64.com/mac/screencapture.html

use std::{error::Error, process::Command};

use base64::{Engine, prelude::BASE64_STANDARD};
use core_graphics::{
    display::CGDisplay,
    event::CGEvent,
    event_source::{CGEventSource, CGEventSourceStateID},
};
use tauri::AppHandle;

use crate::send_screenshot;

/// Function that takes a screenshot and returns it as a data URL.
pub type Capture = fn() -> Result<Option<String>, Box<dyn Error>>;

/// Way to take a screenshot.
pub struct Mode {
    /// Id of the action.
    pub id: &'static str,
    /// Name in the tray menu.
    pub label: &'static str,
    /// Key of the default global shortcut.
    pub key: &'static str,
    /// Takes the screenshot and sends it to the editor.
    pub run: fn(&AppHandle),
}

/// All ways to take a screenshot, in the order of the tray menu.
pub static MODES: [Mode; 3] = [
    Mode {
        id: "area",
        label: "Capture an area",
        key: "Digit8",
        run: |app| send_screenshot(app, capture_selected_area),
    },
    Mode {
        id: "window",
        label: "Capture a window",
        key: "Digit9",
        run: |app| send_screenshot(app, capture_selected_window),
    },
    Mode {
        id: "screen",
        label: "Capture the screen",
        key: "Digit0",
        run: |app| send_screenshot(app, capture_active_display),
    },
];

/// Converts a PNG picture to a data URL.
pub fn to_data_url(picture: &[u8]) -> String {
    format!("data:image/png;base64,{}", BASE64_STANDARD.encode(picture))
}

/// Runs the system capture tool and reads its result.
///
/// - captures into a temporary PNG file with the given arguments
/// - returns the image as a data URL, or nothing if no image was captured
pub fn capture(args: &[&str]) -> Result<Option<String>, Box<dyn Error>> {
    let file = tempfile::Builder::new()
        .prefix("screenshot-")
        .suffix(".png")
        .tempfile()?;
    Command::new("/usr/sbin/screencapture")
        .args(args)
        .arg(file.path())
        .status()?;

    let image = std::fs::read(file.path())?;
    if image.is_empty() {
        return Ok(None);
    }
    Ok(Some(to_data_url(&image)))
}

/// Captures the display that contains the mouse pointer.
///
/// - finds the display under the mouse pointer
/// - captures the area of this display
/// - returns an error if there is no image
fn capture_active_display() -> Result<Option<String>, Box<dyn Error>> {
    let source = CGEventSource::new(CGEventSourceStateID::CombinedSessionState)
        .map_err(|_| "cannot create an event source")?;
    let pointer = CGEvent::new(source)
        .map_err(|_| "cannot read the pointer position")?
        .location();
    let (displays, _) = CGDisplay::displays_with_point(pointer, 1)
        .map_err(|code| format!("cannot find the active display: {code}"))?;
    let display = displays.first().ok_or("no display under the pointer")?;
    let bounds = CGDisplay::new(*display).bounds();

    let area = format!(
        "-R{},{},{},{}",
        bounds.origin.x, bounds.origin.y, bounds.size.width, bounds.size.height
    );
    let image = capture(&["-x", &area])?.ok_or("screencapture returned no image")?;
    Ok(Some(image))
}

/// Captures the window that the user clicks.
///
/// - starts the system window selection
/// - captures the clicked window without its shadow
/// - returns nothing if the user cancels the selection
fn capture_selected_window() -> Result<Option<String>, Box<dyn Error>> {
    capture(&["-x", "-o", "-w"])
}

/// Captures the screen area that the user selects.
///
/// - starts the system area selection
/// - captures the selected area
/// - returns nothing if the user cancels the selection
fn capture_selected_area() -> Result<Option<String>, Box<dyn Error>> {
    capture(&["-x", "-s"])
}
