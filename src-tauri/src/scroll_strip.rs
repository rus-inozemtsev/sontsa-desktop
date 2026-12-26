//! Strip that controls a capture of a scrolled window.
//!
//! @see https://developer.apple.com/documentation/appkit/nswindow/orderfront(_:)
//! @see https://developer.apple.com/documentation/appkit/nsscreen/visibleframe
//! @see https://v2.tauri.app/develop/calling-frontend/#event-system

use std::{
    error::Error,
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
    },
};

use objc2::MainThreadMarker;
use objc2_foundation::{NSPoint, NSRect, NSSize};
use plotno_desktop::shortcuts;
use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::{
    CAPTURE_WINDOW,
    capture_dialog::{self, set_dark, with_panel},
    window_picker::{find_screen_of, to_screen_rect},
    windows::Window,
};

/// Event with the state of the strip.
const STRIP_EVENT: &str = "scroll-strip";

/// Size of the strip in points.
const SIZE: NSSize = NSSize::new(480.0, 52.0);

/// Distance from the strip to the window and to the edges of the screen in points.
const GAP: f64 = 16.0;

/// Window that is captured. The strip is placed next to it.
static WINDOW: Mutex<Option<Window>> = Mutex::new(None);

/// Number of the last capture.
static CAPTURE: AtomicU32 = AtomicU32::new(0);

/// State of the strip for its page.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Strip {
    /// Number of the capture.
    capture: u32,
    is_too_fast: bool,
    /// Global shortcut that ends the capture.
    shortcut: Option<String>,
}

/// Returns the place of the strip.
///
/// - below the window, aligned with its right edge
/// - in the bottom right corner of the screen if there is not enough space below the window
fn get_frame(window: NSRect, screen: NSRect) -> NSRect {
    let left = screen.origin.x + GAP;
    let right = screen.origin.x + screen.size.width - SIZE.width - GAP;
    let bottom = window.origin.y - GAP - SIZE.height;
    let origin = if bottom >= screen.origin.y {
        let x = window.origin.x + window.size.width - SIZE.width;
        NSPoint::new(x.min(right).max(left), bottom)
    } else {
        NSPoint::new(right, screen.origin.y + GAP)
    };
    NSRect::new(origin, SIZE)
}

/// Asks the page to draw the strip for a window. The page shows the strip when it is ready.
pub fn open(app: &AppHandle, window: &Window) -> Result<(), Box<dyn Error>> {
    *WINDOW.lock()? = Some(window.clone());
    CAPTURE.fetch_add(1, Ordering::Relaxed);
    update(app, false)
}

/// Passes the state of the capture to the page.
pub fn update(app: &AppHandle, is_too_fast: bool) -> Result<(), Box<dyn Error>> {
    let shortcut = shortcuts::texts(app).remove(crate::screenshot::SCROLL_ACTION);
    let strip = Strip {
        capture: CAPTURE.load(Ordering::Relaxed),
        is_too_fast,
        shortcut,
    };
    app.emit_to(CAPTURE_WINDOW, STRIP_EVENT, strip)?;
    Ok(())
}

/// Tells whether the strip controls a capture.
pub fn is_open() -> bool {
    WINDOW.lock().is_ok_and(|window| window.is_some())
}

/// Hides the strip.
pub fn close(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    WINDOW.lock()?.take();
    capture_dialog::hide(app)
}

/// Shows the strip next to the captured window without giving it the keyboard.
#[tauri::command]
pub fn show_scroll_strip(is_dark: bool) {
    let window = WINDOW.lock().ok().and_then(|window| window.clone());
    let (Some(window), Some(mtm)) = (window, MainThreadMarker::new()) else {
        return;
    };
    let area = to_screen_rect(&window, mtm);
    let Some(screen) = find_screen_of(area, mtm) else {
        return;
    };
    set_dark(is_dark);
    with_panel(|panel| panel.show_strip(get_frame(area, screen.visibleFrame())));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(x: f64, y: f64, width: f64, height: f64) -> NSRect {
        NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
    }

    const SCREEN: NSRect = NSRect::new(NSPoint::new(0.0, 80.0), NSSize::new(1440.0, 780.0));

    #[test]
    fn places_the_strip_below_the_window() {
        let frame = get_frame(rect(200.0, 300.0, 800.0, 400.0), SCREEN);
        assert_eq!(frame, rect(520.0, 232.0, 480.0, 52.0));
    }

    #[test]
    fn keeps_the_strip_on_the_screen() {
        let frame = get_frame(rect(-300.0, 300.0, 400.0, 400.0), SCREEN);
        assert_eq!(frame.origin.x, 16.0);
        let frame = get_frame(rect(1200.0, 300.0, 400.0, 400.0), SCREEN);
        assert_eq!(frame.origin.x, 944.0);
    }

    #[test]
    fn places_the_strip_in_the_corner_without_space_below() {
        let frame = get_frame(rect(0.0, 80.0, 1440.0, 780.0), SCREEN);
        assert_eq!(frame, rect(944.0, 96.0, 480.0, 52.0));
    }
}
