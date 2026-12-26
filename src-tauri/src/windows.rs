//! Windows of all apps on the screen.
//!
//! @see https://developer.apple.com/documentation/coregraphics/cgwindowlistcopywindowinfo(_:_:)
//! @see https://developer.apple.com/documentation/coregraphics/required-window-list-keys

use core_foundation::{
    base::{CFType, TCFType},
    dictionary::CFDictionary,
    number::CFNumber,
    string::{CFString, CFStringRef},
};
use core_graphics::{
    geometry::CGRect,
    window::{
        CGWindowID, CGWindowListOption, copy_window_info, kCGNullWindowID, kCGWindowAlpha,
        kCGWindowBounds, kCGWindowLayer, kCGWindowListExcludeDesktopElements,
        kCGWindowListOptionIncludingWindow, kCGWindowListOptionOnScreenOnly, kCGWindowNumber,
    },
};

use crate::stitch::stitcher::MIN_HEIGHT;

/// Smallest side of a window that can be selected, in points.
const MIN_SIDE: f64 = MIN_HEIGHT as f64;

/// Window of an app.
#[derive(Clone, Debug)]
pub struct Window {
    pub id: CGWindowID,
    /// Place in points. The origin is the top left corner of the main screen.
    pub bounds: CGRect,
}

/// Properties of a window from the system.
type Properties = CFDictionary<CFString, CFType>;

/// Reads a number from the properties of a window.
fn get_number(properties: &Properties, key: CFStringRef) -> Option<f64> {
    // SAFETY: the keys are constants of the system.
    let key = unsafe { CFString::wrap_under_get_rule(key) };
    properties.find(&key)?.downcast::<CFNumber>()?.to_f64()
}

/// Reads the place of a window from its properties.
fn get_bounds(properties: &Properties) -> Option<CGRect> {
    // SAFETY: the key is a constant of the system.
    let key = unsafe { CFString::wrap_under_get_rule(kCGWindowBounds) };
    let bounds = properties.find(&key)?.downcast::<CFDictionary>()?;
    CGRect::from_dict_representation(&bounds)
}

/// Returns the visible windows of the usual level, from front to back.
///
/// - skips the menus, the panels and the elements of the desktop
/// - skips the transparent and the small windows
fn list(option: CGWindowListOption, id: CGWindowID) -> Vec<Window> {
    let Some(windows) = copy_window_info(option, id) else {
        return Vec::new();
    };
    windows
        .iter()
        .filter_map(|window| {
            // SAFETY: the system returns an array of dictionaries whose keys are strings.
            let properties = unsafe { Properties::wrap_under_get_rule((*window).cast()) };
            // SAFETY: the keys are constants of the system.
            let (number, layer, alpha) = unsafe {
                (
                    get_number(&properties, kCGWindowNumber)?,
                    get_number(&properties, kCGWindowLayer)?,
                    get_number(&properties, kCGWindowAlpha)?,
                )
            };
            let bounds = get_bounds(&properties)?;
            let is_usual = layer == 0.0
                && alpha > 0.0
                && bounds.size.width >= MIN_SIDE
                && bounds.size.height >= MIN_SIDE;
            is_usual.then_some(Window {
                id: number as CGWindowID,
                bounds,
            })
        })
        .collect()
}

/// Returns the visible windows, from front to back.
pub fn list_visible() -> Vec<Window> {
    list(
        kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
        kCGNullWindowID,
    )
}

/// Returns the current state of a window, or nothing if it is closed.
pub fn find(id: CGWindowID) -> Option<Window> {
    list(kCGWindowListOptionIncludingWindow, id)
        .into_iter()
        .find(|window| window.id == id)
}
