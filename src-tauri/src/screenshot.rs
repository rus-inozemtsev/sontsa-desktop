//! @see https://docs.rs/core-graphics/latest/core_graphics/display/struct.CGDisplay.html
//! @see https://ss64.com/mac/screencapture.html
//! @see https://github.com/rus-inozemtsev/plotno-desktop#global-shortcuts

use std::{error::Error, process::Command};

use base64::{Engine, prelude::BASE64_STANDARD};
use core_graphics::{
    display::CGDisplay,
    event::CGEvent,
    event_source::{CGEventSource, CGEventSourceStateID},
};
use serde::Serialize;
use tauri::AppHandle;

use crate::{capture_dialog, scroll_capture, window_stream};

/// Id of the action that captures a window while the user scrolls it.
pub const SCROLL_ACTION: &str = "scroll";

/// Reason that ends a capture with scrolling before the user does.
#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum ScrollEnd {
    /// The last pictures have no common part with the long picture.
    Lost,
    /// The picture has reached the largest size.
    Limit,
    /// The window was closed or resized.
    Window,
}

/// New screenshot.
#[derive(Clone)]
pub struct Screenshot {
    /// PNG picture.
    pub picture: Vec<u8>,
    /// Whether the picture is longer than the captured window.
    pub is_scrolled: bool,
    /// Reason that has ended a capture with scrolling early.
    pub end: Option<ScrollEnd>,
}

impl From<Vec<u8>> for Screenshot {
    /// Creates a screenshot of the usual size.
    fn from(picture: Vec<u8>) -> Self {
        Self {
            picture,
            is_scrolled: false,
            end: None,
        }
    }
}

/// Function that takes a screenshot, or returns nothing if the user cancels it.
pub type Capture = fn(&AppHandle) -> Result<Option<Screenshot>, Box<dyn Error>>;

/// Way to take a screenshot.
pub struct Mode {
    /// Id of the action.
    pub id: &'static str,
    /// Name in the tray menu.
    pub label: &'static str,
    /// Default global shortcut.
    pub key: &'static str,
    /// Takes the screenshot and asks what to do with it.
    pub run: fn(&AppHandle),
}

/// All ways to take a screenshot.
static MODES: [Mode; 3] = [
    Mode {
        id: "screen",
        label: "Capture the screen",
        key: "shift+super+Digit8",
        run: |app| capture_dialog::take(app, capture_active_display),
    },
    Mode {
        id: "area",
        label: "Capture an area or a window",
        key: "shift+super+Digit9",
        run: |app| capture_dialog::take(app, capture_selection),
    },
    Mode {
        id: SCROLL_ACTION,
        label: "Capture a scrolling window",
        key: "shift+super+Digit0",
        run: scroll_capture::toggle,
    },
];

/// Returns the ways to take a screenshot that the system supports, in the order of the tray menu.
pub fn modes() -> impl Iterator<Item = &'static Mode> {
    MODES
        .iter()
        .filter(|mode| mode.id != SCROLL_ACTION || window_stream::is_supported())
}

/// Converts a PNG picture to a data URL.
pub fn to_data_url(picture: &[u8]) -> String {
    format!("data:image/png;base64,{}", BASE64_STANDARD.encode(picture))
}

/// Runs the system capture tool and reads its result.
///
/// - captures into a temporary PNG file with the given arguments
/// - returns the image, or nothing if no image was captured
pub fn capture(args: &[&str]) -> Result<Option<Vec<u8>>, Box<dyn Error>> {
    let file = tempfile::Builder::new()
        .prefix("screenshot-")
        .suffix(".png")
        .tempfile()?;
    Command::new("/usr/sbin/screencapture")
        .args(args)
        .arg(file.path())
        .status()?;

    let image = std::fs::read(file.path())?;
    Ok((!image.is_empty()).then_some(image))
}

/// Captures the display that contains the mouse pointer.
///
/// - finds the display under the mouse pointer
/// - captures the area of this display
/// - returns an error if there is no image
fn capture_active_display(_app: &AppHandle) -> Result<Option<Screenshot>, Box<dyn Error>> {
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
    Ok(Some(image.into()))
}

/// Captures the area or the window that the user selects.
///
/// - starts the system selection of an area, in which the space bar switches between an area and a window
/// - captures a window without its shadow
/// - returns nothing if the user cancels the selection
fn capture_selection(_app: &AppHandle) -> Result<Option<Screenshot>, Box<dyn Error>> {
    Ok(capture(&["-x", "-o", "-i"])?.map(Screenshot::from))
}
