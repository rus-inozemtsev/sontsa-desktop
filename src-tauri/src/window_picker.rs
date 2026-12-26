//! Selection of a window with the mouse.
//!
//! @see https://developer.apple.com/documentation/appkit/nstrackingarea
//! @see https://developer.apple.com/documentation/appkit/nswindow/ignoresmouseevents
//! @see https://developer.apple.com/documentation/appkit/nsbox
//! @see https://tailwindcss.com/docs/colors

use std::{cell::RefCell, error::Error, sync::mpsc};

use objc2::{
    AnyThread, MainThreadMarker, MainThreadOnly, define_class, msg_send, rc::Retained,
    runtime::NSObjectProtocol,
};
use objc2_app_kit::{
    NSBackingStoreType, NSBox, NSBoxType, NSColor, NSCursor, NSEvent, NSPanel,
    NSPopUpMenuWindowLevel, NSScreen, NSTitlePosition, NSTrackingArea, NSTrackingAreaOptions,
    NSView, NSWindowAnimationBehavior, NSWindowCollectionBehavior, NSWindowStyleMask,
};
use objc2_foundation::{NSPoint, NSPointInRect, NSRect, NSSize};
use tauri::AppHandle;

use crate::windows::{self, Window};

/// Color of the highlight. Matches `blue-500` of Tailwind.
const COLOR: (f64, f64, f64) = (43.0 / 255.0, 127.0 / 255.0, 1.0);

/// Opacity of the filling of the highlight.
const FILL_OPACITY: f64 = 0.2;

/// Width of the border of the highlight in points.
const BORDER_WIDTH: f64 = 4.0;

/// Radius of the corners of the highlight in points.
const CORNER_RADIUS: f64 = 16.0;

/// Code of the Escape key.
const ESCAPE: u16 = 53;

/// Window that the user has selected.
pub struct Selection {
    pub window: Window,
    /// Number of pixels in a point on the screen with the window.
    pub scale: f64,
}

/// Transparent panel over a screen and the highlight on it.
struct Cover {
    panel: Retained<CoverPanel>,
    highlight: Retained<NSBox>,
}

/// Running selection.
struct Picker {
    covers: Vec<Cover>,
    selected: Option<Window>,
    sender: mpsc::Sender<Option<Selection>>,
}

thread_local! {
    /// Running selection. Only the main thread has it.
    static PICKER: RefCell<Option<Picker>> = const { RefCell::new(None) };
}

define_class!(
    /// Transparent panel that receives the keyboard without activating the app.
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[name = "SontsaCoverPanel"]
    struct CoverPanel;

    unsafe impl NSObjectProtocol for CoverPanel {}

    impl CoverPanel {
        /// Allows the panel without a title bar to receive the keyboard.
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            true
        }
    }
);

define_class!(
    /// View that follows the mouse and the keyboard during the selection.
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[name = "SontsaCoverView"]
    struct CoverView;

    unsafe impl NSObjectProtocol for CoverView {}

    impl CoverView {
        /// Allows the view to receive the keys.
        #[unsafe(method(acceptsFirstResponder))]
        fn accepts_first_responder(&self) -> bool {
            true
        }

        /// Receives the mouse in place of the highlight.
        #[unsafe(method(hitTest:))]
        fn hit_test(&self, _point: NSPoint) -> *mut NSView {
            std::ptr::from_ref(self).cast_mut().cast()
        }

        /// Accepts the click that activates the panel.
        #[unsafe(method(acceptsFirstMouse:))]
        fn accepts_first_mouse(&self, _event: Option<&NSEvent>) -> bool {
            true
        }

        /// Highlights the window under the pointer.
        #[unsafe(method(mouseMoved:))]
        fn move_mouse(&self, _event: &NSEvent) {
            update(self.mtm());
        }

        /// Sets the pointer for the window under it.
        #[unsafe(method(cursorUpdate:))]
        fn update_cursor(&self, _event: &NSEvent) {
            update(self.mtm());
        }

        /// Ends the selection with the window under the pointer.
        #[unsafe(method(mouseUp:))]
        fn release_mouse(&self, _event: &NSEvent) {
            update(self.mtm());
            let is_selected = PICKER.with_borrow(|picker| {
                picker.as_ref().is_some_and(|picker| picker.selected.is_some())
            });
            if is_selected {
                finish(self.mtm());
            }
        }

        /// Cancels the selection when the user presses Escape.
        #[unsafe(method(keyDown:))]
        fn press_key(&self, event: &NSEvent) {
            if event.keyCode() == ESCAPE {
                PICKER.with_borrow_mut(|picker| {
                    if let Some(picker) = picker {
                        picker.selected = None;
                    }
                });
                finish(self.mtm());
            }
        }
    }
);

/// Returns the height of the screen from which the system counts the coordinates.
fn get_main_height(mtm: MainThreadMarker) -> f64 {
    NSScreen::screens(mtm)
        .firstObject()
        .map_or(0.0, |screen| screen.frame().size.height)
}

/// Converts the place of a window to the coordinates of AppKit, whose origin is at the bottom left.
pub fn to_screen_rect(window: &Window, mtm: MainThreadMarker) -> NSRect {
    let bounds = window.bounds;
    let bottom = get_main_height(mtm) - bounds.origin.y - bounds.size.height;
    NSRect::new(
        NSPoint::new(bounds.origin.x, bottom),
        NSSize::new(bounds.size.width, bounds.size.height),
    )
}

/// Returns the screen with the largest part of a rectangle.
pub fn find_screen_of(area: NSRect, mtm: MainThreadMarker) -> Option<Retained<NSScreen>> {
    let get_length = |start: f64, size: f64, other_start: f64, other_size: f64| {
        ((start + size).min(other_start + other_size) - start.max(other_start)).max(0.0)
    };
    let get_part = |screen: &NSScreen| {
        let frame = screen.frame();
        let (origin, size) = (area.origin, area.size);
        get_length(origin.x, size.width, frame.origin.x, frame.size.width)
            * get_length(origin.y, size.height, frame.origin.y, frame.size.height)
    };
    NSScreen::screens(mtm)
        .into_iter()
        .max_by(|first, second| get_part(first).total_cmp(&get_part(second)))
}

/// Finds the front window under the pointer and highlights it on each screen.
///
/// - shows a hand over a window and an arrow over other places
/// - rounds the corners of the highlight unless the window fills the screen
fn update(mtm: MainThreadMarker) {
    let pointer = NSEvent::mouseLocation();
    let found = windows::list_visible()
        .into_iter()
        .map(|window| (to_screen_rect(&window, mtm), window))
        .find(|(area, _)| NSPointInRect(pointer, *area));
    if found.is_some() {
        NSCursor::pointingHandCursor().set();
    } else {
        NSCursor::arrowCursor().set();
    }
    PICKER.with_borrow_mut(|picker| {
        let Some(picker) = picker else {
            return;
        };
        for Cover { panel, highlight } in &picker.covers {
            highlight.setHidden(found.is_none());
            if let Some((area, _)) = &found {
                let screen = panel.frame();
                let radius = if *area == screen { 0.0 } else { CORNER_RADIUS };
                highlight.setCornerRadius(radius);
                highlight.setFrame(NSRect::new(
                    NSPoint::new(
                        area.origin.x - screen.origin.x,
                        area.origin.y - screen.origin.y,
                    ),
                    area.size,
                ));
            }
        }
        picker.selected = found.map(|(_, window)| window);
    });
}

/// Hides the panels, which live until the end of the current event, and passes the selected window to the thread that waits for it.
fn finish(mtm: MainThreadMarker) {
    let Some(picker) = PICKER.take() else {
        return;
    };
    for cover in picker.covers {
        cover.panel.orderOut(None);
        let _ = Retained::autorelease_ptr(cover.panel);
    }
    NSCursor::arrowCursor().set();
    let selection = picker.selected.map(|window| Selection {
        scale: find_screen_of(to_screen_rect(&window, mtm), mtm)
            .map_or(1.0, |screen| screen.backingScaleFactor()),
        window,
    });
    let _ = picker.sender.send(selection);
}

/// Creates the hidden highlight of a window.
fn create_highlight(mtm: MainThreadMarker) -> Retained<NSBox> {
    let (red, green, blue) = COLOR;
    let highlight = NSBox::initWithFrame(NSBox::alloc(mtm), NSRect::ZERO);
    highlight.setBoxType(NSBoxType::Custom);
    highlight.setTitlePosition(NSTitlePosition::NoTitle);
    highlight.setBorderWidth(BORDER_WIDTH);
    highlight.setBorderColor(&NSColor::colorWithSRGBRed_green_blue_alpha(
        red, green, blue, 1.0,
    ));
    highlight.setFillColor(&NSColor::colorWithSRGBRed_green_blue_alpha(
        red,
        green,
        blue,
        FILL_OPACITY,
    ));
    highlight.setHidden(true);
    highlight
}

/// Shows a transparent panel over a screen.
///
/// - places the panel above the other windows, on all desktops and next to full-screen apps
/// - makes the panel receive the mouse in its transparent parts
fn create_cover(screen: &NSScreen, mtm: MainThreadMarker) -> Cover {
    let frame = screen.frame();
    let style = NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel;
    // SAFETY: this is the designated initializer of the parent class.
    let panel: Retained<CoverPanel> = unsafe {
        msg_send![
            CoverPanel::alloc(mtm),
            initWithContentRect: frame,
            styleMask: style,
            backing: NSBackingStoreType::Buffered,
            defer: false,
        ]
    };
    // SAFETY: the panel is kept in `PICKER`, so it must not be released when it is closed.
    unsafe { panel.setReleasedWhenClosed(false) };
    panel.setOpaque(false);
    panel.setBackgroundColor(Some(&NSColor::clearColor()));
    panel.setHasShadow(false);
    panel.setHidesOnDeactivate(false);
    panel.setIgnoresMouseEvents(false);
    panel.setAnimationBehavior(NSWindowAnimationBehavior::None);
    panel.setLevel(NSPopUpMenuWindowLevel);
    panel.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    let area = NSRect::new(NSPoint::ZERO, frame.size);
    // SAFETY: this is the designated initializer of the parent class.
    let view: Retained<CoverView> =
        unsafe { msg_send![CoverView::alloc(mtm), initWithFrame: area] };
    // SAFETY: the view owns the area, and the area has no additional data.
    let tracking = unsafe {
        NSTrackingArea::initWithRect_options_owner_userInfo(
            NSTrackingArea::alloc(),
            area,
            NSTrackingAreaOptions::MouseMoved
                | NSTrackingAreaOptions::CursorUpdate
                | NSTrackingAreaOptions::ActiveAlways,
            Some(&view),
            None,
        )
    };
    view.addTrackingArea(&tracking);
    let highlight = create_highlight(mtm);
    view.addSubview(&highlight);
    panel.setContentView(Some(&view));
    panel.makeFirstResponder(Some(&view));
    panel.setFrame_display(frame, true);
    panel.orderFrontRegardless();
    Cover { panel, highlight }
}

/// Starts the selection on all screens and gives the keyboard to the screen with the pointer.
///
/// - without screens — selects nothing
fn start(sender: mpsc::Sender<Option<Selection>>) {
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    let covers: Vec<Cover> = NSScreen::screens(mtm)
        .iter()
        .map(|screen| create_cover(&screen, mtm))
        .collect();
    if covers.is_empty() {
        let _ = sender.send(None);
        return;
    }
    let pointer = NSEvent::mouseLocation();
    let active = covers
        .iter()
        .find(|cover| NSPointInRect(pointer, cover.panel.frame()))
        .or(covers.first());
    if let Some(cover) = active {
        cover.panel.makeKeyAndOrderFront(None);
    }
    PICKER.set(Some(Picker {
        covers,
        selected: None,
        sender,
    }));
    update(mtm);
}

/// Lets the user select a window and returns it, or nothing if the user presses Escape.
///
/// - runs on a background thread and waits for the selection
pub fn pick(app: &AppHandle) -> Result<Option<Selection>, Box<dyn Error>> {
    let (sender, receiver) = mpsc::channel();
    app.run_on_main_thread(move || start(sender))?;
    Ok(receiver.recv()?)
}
