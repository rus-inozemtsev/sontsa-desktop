//! Drag of a file from a view to other apps.
//!
//! @see https://developer.apple.com/documentation/appkit/nsview/begindraggingsession(with:event:source:)
//! @see https://developer.apple.com/documentation/appkit/nsdraggingsource
//! @see https://developer.apple.com/documentation/appkit/nswindow/windownumber(at:belowwindowwithwindownumber:)
//! @see https://docs.rs/objc2/latest/objc2/macro.define_class.html

use std::{
    cell::{Cell, RefCell},
    path::Path,
};

use objc2::{
    AnyThread, DefinedClass, MainThreadOnly, Message, define_class, msg_send,
    rc::Retained,
    runtime::{NSObject, NSObjectProtocol, ProtocolObject},
};
use objc2_app_kit::{
    NSDragOperation, NSDraggingContext, NSDraggingItem, NSDraggingSession, NSDraggingSource,
    NSEvent, NSEventModifierFlags, NSEventType, NSImage, NSView, NSWindow,
};
use objc2_foundation::{NSArray, NSPoint, NSRect, NSSize, NSString, NSURL};

/// Longest side of the picture under the pointer.
const PREVIEW_SIZE: f64 = 160.0;

/// Bit of the left button in the mask of the pressed mouse buttons.
const LEFT_BUTTON: usize = 1;

/// Point outside a window, in its coordinates.
const OUTSIDE: NSPoint = NSPoint::new(-1.0, -1.0);

/// Function that receives whether another app has accepted the file.
type End = Box<dyn FnOnce(bool)>;

/// View that a drag starts from and the functions that the drag calls.
struct Handlers {
    view: Retained<NSView>,
    begin: fn(),
    end: Cell<Option<End>>,
}

define_class!(
    /// Source of a drag that only allows copying.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "SontsaDragSource"]
    #[ivars = Handlers]
    struct DragSource;

    unsafe impl NSObjectProtocol for DragSource {}

    unsafe impl NSDraggingSource for DragSource {
        /// Allows only copying of the file.
        #[unsafe(method(draggingSession:sourceOperationMaskForDraggingContext:))]
        fn get_operations(
            &self,
            _session: &NSDraggingSession,
            _context: NSDraggingContext,
        ) -> NSDragOperation {
            NSDragOperation::Copy
        }

        /// Tells that the drag has begun.
        #[unsafe(method(draggingSession:willBeginAtPoint:))]
        fn begin(&self, _session: &NSDraggingSession, _point: NSPoint) {
            (self.ivars().begin)();
        }

        /// Finishes the press in the view and tells whether another app has accepted the file.
        #[unsafe(method(draggingSession:endedAtPoint:operation:))]
        fn end(&self, _session: &NSDraggingSession, point: NSPoint, operation: NSDragOperation) {
            let is_accepted = operation != NSDragOperation::None;
            release_button(&self.ivars().view, point, is_accepted);
            if let Some(end) = self.ivars().end.take() {
                end(is_accepted);
            }
        }
    }
);

thread_local! {
    /// Source of the last drag. Only the main thread has it.
    static SOURCE: RefCell<Option<Retained<DragSource>>> = const { RefCell::new(None) };
}

/// Creates an event of the left mouse button at a point of a window.
fn create_event(window: &NSWindow, kind: NSEventType, point: NSPoint) -> Option<Retained<NSEvent>> {
    NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
        kind,
        point,
        NSEventModifierFlags::empty(),
        0.0,
        window.windowNumber(),
        None,
        0,
        1,
        1.0,
    )
}

/// Tells whether the user has released the button at a point of the screen where a window is on top.
///
/// The button is still pressed if the user has cancelled the drag with the keyboard.
fn is_released_over(window: &NSWindow, point: NSPoint) -> bool {
    NSEvent::pressedMouseButtons() & LEFT_BUTTON == 0
        && NSWindow::windowNumberAtPoint_belowWindowWithWindowNumber(point, 0, window.mtm())
            == window.windowNumber()
}

/// Tells a view that the left mouse button is released.
///
/// The system sends the real release to the drag and not to the view.
///
/// - no app has accepted the file and the button is released over the window — uses that point of the screen
/// - otherwise — uses a point outside the window
fn release_button(view: &NSView, point: NSPoint, is_accepted: bool) {
    let Some(window) = view.window() else {
        return;
    };
    let position = if !is_accepted && is_released_over(&window, point) {
        window.convertPointFromScreen(point)
    } else {
        OUTSIDE
    };
    if let Some(release) = create_event(&window, NSEventType::LeftMouseUp, position) {
        view.mouseUp(&release);
    }
}

/// Returns the size of the picture under the pointer.
///
/// - keeps the proportions
/// - never makes the picture larger
fn fit(size: NSSize) -> NSSize {
    let scale = (PREVIEW_SIZE / size.width.max(size.height)).min(1.0);
    NSSize::new(size.width * scale, size.height * scale)
}

/// Starts a drag of a picture file from a view and returns whether it has started.
///
/// - does nothing if the left mouse button is not pressed
/// - shows a small picture under the pointer
/// - calls `begin` when the drag begins and `end` when it ends
/// - tells the view that the mouse button is released when the drag ends
pub fn start(view: &NSView, file: &Path, begin: fn(), end: impl FnOnce(bool) + 'static) -> bool {
    if NSEvent::pressedMouseButtons() & LEFT_BUTTON == 0 {
        return false;
    }
    let Some(window) = view.window() else {
        return false;
    };
    let path = NSString::from_str(&file.to_string_lossy());
    let (Some(press), Some(image)) = (
        create_event(
            &window,
            NSEventType::LeftMouseDragged,
            window.mouseLocationOutsideOfEventStream(),
        ),
        NSImage::initWithContentsOfFile(NSImage::alloc(), &path),
    ) else {
        return false;
    };

    let size = fit(image.size());
    let pointer = view.convertPoint_fromView(press.locationInWindow(), None);
    let origin = NSPoint::new(pointer.x - size.width / 2.0, pointer.y - size.height / 2.0);
    let url = NSURL::fileURLWithPath(&path);
    let item = NSDraggingItem::initWithPasteboardWriter(
        NSDraggingItem::alloc(),
        ProtocolObject::from_ref(&*url),
    );
    // SAFETY: a picture is a valid content of a dragging item.
    unsafe { item.setDraggingFrame_contents(NSRect::new(origin, size), Some(&image)) };

    let source = DragSource::alloc(view.mtm()).set_ivars(Handlers {
        view: view.retain(),
        begin,
        end: Cell::new(Some(Box::new(end))),
    });
    // SAFETY: this is the designated initializer of the parent class.
    let source: Retained<DragSource> = unsafe { msg_send![super(source), init] };
    SOURCE.set(Some(source.clone()));
    view.beginDraggingSessionWithItems_event_source(
        &NSArray::from_retained_slice(&[item]),
        &press,
        ProtocolObject::from_ref(&*source),
    );
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fits_the_picture_under_the_pointer() {
        assert_eq!(fit(NSSize::new(1600.0, 800.0)), NSSize::new(160.0, 80.0));
        assert_eq!(fit(NSSize::new(80.0, 320.0)), NSSize::new(40.0, 160.0));
        assert_eq!(fit(NSSize::new(20.0, 10.0)), NSSize::new(20.0, 10.0));
    }
}
