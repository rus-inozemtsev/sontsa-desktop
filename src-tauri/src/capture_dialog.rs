//! Dialog that asks what to do with a new screenshot.
//!
//! @see https://developer.apple.com/documentation/appkit/nswindow/stylemask-swift.struct/nonactivatingpanel
//! @see https://developer.apple.com/documentation/appkit/nswindow/collectionbehavior-swift.struct
//! @see https://developer.apple.com/documentation/appkit/nsrunningapplication/activate(options:)
//! @see https://developer.apple.com/documentation/appkit/nspasteboard/setdata(_:fortype:)
//! @see https://developer.apple.com/documentation/appkit/nswindow/ignoresmouseevents
//! @see https://docs.rs/tauri/latest/tauri/webview/struct.WebviewWindow.html#method.with_webview
//! @see https://docs.rs/tauri/latest/tauri/ipc/struct.Response.html

use std::{
    cell::{Cell, OnceCell, RefCell},
    error::Error,
    path::Path,
    sync::{Mutex, MutexGuard, PoisonError, mpsc},
    thread,
};

use objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send, rc::Retained};
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization, NSAppearanceNameAqua, NSAppearanceNameDarkAqua,
    NSApplication, NSApplicationActivationOptions, NSBackingStoreType, NSEvent, NSPanel,
    NSPasteboard, NSPasteboardTypePNG, NSPopUpMenuWindowLevel, NSRunningApplication, NSScreen,
    NSView, NSWindow, NSWindowAnimationBehavior, NSWindowButton, NSWindowCollectionBehavior,
    NSWindowStyleMask, NSWindowTitleVisibility, NSWorkspace,
};
use objc2_foundation::{NSData, NSPoint, NSPointInRect, NSRect, NSSize};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, ipc::Response};

use crate::{
    CAPTURE_WINDOW, drag_out, dragged_files, export, opened, screen_access,
    screenshot::{Capture, Screenshot, ScrollEnd, to_data_url},
    scroll_strip,
};

/// Event that tells the page to read the screenshot.
const TAKEN_EVENT: &str = "capture-taken";

/// Lock that lets only one screenshot be taken or dragged at a time.
static CAPTURING: Mutex<()> = Mutex::new(());

/// Screenshot that waits for the decision of the user.
static PENDING: Mutex<Option<Screenshot>> = Mutex::new(None);

/// Distance from the left and top edges of the panel to its buttons. Matches the main window.
const BUTTONS_POSITION: NSPoint = NSPoint::new(16.0, 24.0);

/// Height of the header on the page. Matches `window-header` of the styles.
const HEADER_HEIGHT: f64 = 44.0;

/// Views and the state of the panel.
#[derive(Default)]
pub struct PanelState {
    /// Size of the dialog.
    size: Cell<NSSize>,
    /// View with the page.
    page: OnceCell<Retained<NSView>>,
    /// View over the header of the page that moves the panel.
    handle: OnceCell<Retained<NSView>>,
    /// Whether the panel shows the strip of a capture with scrolling.
    is_strip: Cell<bool>,
}

define_class!(
    /// Panel that forgets the picture when it is closed.
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[name = "SontsaCapturePanel"]
    #[ivars = PanelState]
    pub struct CapturePanel;

    impl CapturePanel {
        /// Gives the keyboard only to the dialog.
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            !self.ivars().is_strip.get()
        }

        /// Hides the panel, forgets the picture and returns to the previous app.
        #[unsafe(method(close))]
        fn close_panel(&self) {
            pending().take();
            // SAFETY: the method of the parent class has the same signature.
            unsafe {
                let _: () = msg_send![super(self), close];
            }
            return_to_previous_app(self.mtm());
        }
    }
);

impl CapturePanel {
    /// Changes the panel to the strip or to the dialog.
    ///
    /// - resizes the panel and its page
    /// - shows the title bar with the buttons and the view that moves the panel only for the dialog
    fn set_layout(&self, frame: NSRect, is_strip: bool) {
        let state = self.ivars();
        state.is_strip.set(is_strip);
        self.setMovable(!is_strip);
        if let Some(bar) = get_title_bar(self) {
            bar.setHidden(is_strip);
        }
        self.setFrame_display(frame, true);
        if let Some(page) = state.page.get() {
            page.setFrame(NSRect::new(NSPoint::ZERO, frame.size));
        }
        if let Some(handle) = state.handle.get() {
            handle.setHidden(is_strip);
        }
    }

    /// Shows the strip without giving it the keyboard.
    pub fn show_strip(&self, frame: NSRect) {
        self.set_layout(frame, true);
        self.orderFrontRegardless();
    }
}

thread_local! {
    /// Panel with the page of the dialog. Only the main thread has it.
    static PANEL: OnceCell<Retained<CapturePanel>> = const { OnceCell::new() };

    /// App that was active when the dialog appeared, unless it was this app.
    static PREVIOUS_APP: RefCell<Option<Retained<NSRunningApplication>>> =
        const { RefCell::new(None) };
}

/// Returns the screenshot that waits for the decision.
fn pending() -> MutexGuard<'static, Option<Screenshot>> {
    PENDING.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Remembers the active app if it is not this one.
fn remember_active_app(mtm: MainThreadMarker) {
    let app = if NSApplication::sharedApplication(mtm).isActive() {
        None
    } else {
        NSWorkspace::sharedWorkspace().frontmostApplication()
    };
    if app.is_some() {
        PREVIOUS_APP.set(app);
    }
}

/// Activates the app that was active before the dialog.
///
/// - does nothing if the dialog did not activate this app
/// - does nothing if the user has chosen the main window of this app
fn return_to_previous_app(mtm: MainThreadMarker) {
    let Some(previous) = PREVIOUS_APP.take() else {
        return;
    };
    let app = NSApplication::sharedApplication(mtm);
    if app.isActive() && app.mainWindow().is_none() {
        previous.activateWithOptions(NSApplicationActivationOptions::empty());
    }
}

/// Calls a function with the panel. Call it on the main thread.
pub fn with_panel(run: impl FnOnce(&CapturePanel)) {
    PANEL.with(|cell| {
        if let Some(panel) = cell.get() {
            run(panel);
        }
    });
}

/// Returns the view with the buttons of the panel.
fn get_title_bar(panel: &NSWindow) -> Option<Retained<NSView>> {
    let close = panel.standardWindowButton(NSWindowButton::CloseButton)?;
    // SAFETY: the views are used only on the main thread during this call.
    unsafe { close.superview().and_then(|view| view.superview()) }
}

/// Moves the buttons of the panel to their place in the header.
///
/// - makes the title bar high enough for the position of the buttons
/// - places the buttons from left to right with their usual spacing
fn place_buttons(panel: &NSWindow) {
    let buttons = [
        NSWindowButton::CloseButton,
        NSWindowButton::MiniaturizeButton,
        NSWindowButton::ZoomButton,
    ]
    .map(|kind| panel.standardWindowButton(kind));
    let [Some(close), Some(minimize), Some(zoom)] = buttons else {
        return;
    };
    let Some(bar) = get_title_bar(panel) else {
        return;
    };
    let step = minimize.frame().origin.x - close.frame().origin.x;
    let mut frame = bar.frame();
    frame.size.height = close.frame().size.height + BUTTONS_POSITION.y;
    frame.origin.y = panel.frame().size.height - frame.size.height;
    bar.setFrame(frame);
    let mut x = BUTTONS_POSITION.x;
    for button in [close, minimize, zoom] {
        button.setFrameOrigin(NSPoint::new(x, button.frame().origin.y));
        x += step;
    }
}

/// Creates the hidden panel of the dialog.
///
/// - creates a panel that receives the keyboard without activating the app
/// - places it above the other windows, on all desktops and next to full-screen apps
/// - moves the page from its window to the panel and stops it from receiving dragged files
/// - covers the header of the page with a view that moves the panel
/// - deletes the old files of dragged pictures
pub fn create(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    dragged_files::clean();
    let window = app
        .get_webview_window(CAPTURE_WINDOW)
        .ok_or("there is no window for the dialog")?;
    window.with_webview(|webview| {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        // SAFETY: Tauri passes a valid view that lives as long as its window.
        let Some(page) = (unsafe { Retained::retain(webview.inner().cast::<NSView>()) }) else {
            return;
        };
        let size = page.frame().size;
        let style = NSWindowStyleMask::Titled
            | NSWindowStyleMask::Closable
            | NSWindowStyleMask::FullSizeContentView
            | NSWindowStyleMask::NonactivatingPanel;
        // SAFETY: this is the designated initializer of the parent class.
        let panel: Retained<CapturePanel> = unsafe {
            msg_send![
                super(CapturePanel::alloc(mtm).set_ivars(PanelState::default())),
                initWithContentRect: NSRect::new(NSPoint::ZERO, size),
                styleMask: style,
                backing: NSBackingStoreType::Buffered,
                defer: false,
            ]
        };
        // SAFETY: the panel is kept in `PANEL`, so it must not be released when it is closed.
        unsafe { panel.setReleasedWhenClosed(false) };
        panel.setTitlebarAppearsTransparent(true);
        panel.setTitleVisibility(NSWindowTitleVisibility::Hidden);
        panel.setMovableByWindowBackground(true);
        panel.setHidesOnDeactivate(false);
        panel.setCanHide(false);
        panel.setAnimationBehavior(NSWindowAnimationBehavior::None);
        panel.setLevel(NSPopUpMenuWindowLevel);
        panel.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::FullScreenAuxiliary
                | NSWindowCollectionBehavior::IgnoresCycle,
        );
        if let Some(content) = panel.contentView() {
            page.setFrame(content.bounds());
            page.unregisterDraggedTypes();
            content.addSubview(&page);
            let handle = NSView::initWithFrame(
                NSView::alloc(mtm),
                NSRect::new(
                    NSPoint::new(0.0, size.height - HEADER_HEIGHT),
                    NSSize::new(size.width, HEADER_HEIGHT),
                ),
            );
            content.addSubview(&handle);
            let _ = panel.ivars().handle.set(handle);
        }
        panel.makeFirstResponder(Some(&page));
        panel.ivars().size.set(size);
        let _ = panel.ivars().page.set(page);
        PANEL.with(|cell| {
            let _ = cell.set(panel);
        });
    })?;
    Ok(())
}

/// Closes the dialog and forgets its picture.
///
/// - runs on the main thread, which has the panel
#[tauri::command]
pub fn close_capture() {
    with_panel(|panel| panel.close());
}

/// Hides the dialog and keeps its picture.
///
/// - runs on the main thread, which has the panel
/// - returns after the dialog is hidden
pub fn hide(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    let (sender, receiver) = mpsc::channel();
    app.run_on_main_thread(move || {
        with_panel(|panel| panel.orderOut(None));
        let _ = sender.send(());
    })?;
    receiver.recv()?;
    Ok(())
}

/// Takes a screenshot and asks what to do with it.
///
/// - runs on a background thread
/// - does nothing while another screenshot is being taken or dragged
/// - deletes the old files of dragged pictures
/// - checks the screen recording permission
/// - hides the previous dialog
/// - keeps the picture, or the previous one if there is no new picture
/// - tells the page to show the dialog with this picture
/// - logs an error if a step fails
pub fn take(app: &AppHandle, capture: Capture) {
    let app = app.clone();
    thread::spawn(move || {
        let Ok(_guard) = CAPTURING.try_lock() else {
            return;
        };
        dragged_files::clean();
        let run = || -> Result<(), Box<dyn Error>> {
            if !screen_access::ensure(&app)? {
                return Ok(());
            }
            hide(&app)?;
            let result = capture(&app).map(|screenshot| {
                if screenshot.is_some() {
                    *pending() = screenshot;
                }
            });
            app.emit_to(CAPTURE_WINDOW, TAKEN_EVENT, ())?;
            result
        };
        if let Err(error) = run() {
            eprintln!("Failed to take a screenshot: {error}");
        }
    });
}

/// Returns the picture that waits for the decision, or no bytes if there is none.
#[tauri::command]
pub fn read_capture() -> Response {
    let picture = pending()
        .as_ref()
        .map(|screenshot| screenshot.picture.clone());
    Response::new(picture.unwrap_or_default())
}

/// Result of a capture with scrolling for the dialog.
#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollResult {
    is_scrolled: bool,
    end: Option<ScrollEnd>,
}

/// Returns whether the picture is longer than the window and why its capture has ended early.
#[tauri::command]
pub fn get_scroll_result() -> ScrollResult {
    pending()
        .as_ref()
        .map(|screenshot| ScrollResult {
            is_scrolled: screenshot.is_scrolled,
            end: screenshot.end,
        })
        .unwrap_or_default()
}

/// Returns the screen that contains the mouse pointer, or the main one.
fn find_screen(mtm: MainThreadMarker) -> Option<Retained<NSScreen>> {
    let pointer = NSEvent::mouseLocation();
    NSScreen::screens(mtm)
        .into_iter()
        .find(|screen| NSPointInRect(pointer, screen.frame()))
        .or_else(|| NSScreen::mainScreen(mtm))
}

/// Shows the dialog in the center of the screen with the mouse pointer. Call it on the main thread.
///
/// - does nothing if no picture waits for the decision or a window is captured with scrolling
/// - remembers the active app
/// - gives the dialog the keyboard
fn show() {
    let Some(mtm) = MainThreadMarker::new() else {
        return;
    };
    if pending().is_none() || scroll_strip::is_open() {
        return;
    }
    PANEL.with(|cell| {
        let Some(panel) = cell.get() else {
            return;
        };
        let size = panel.ivars().size.get();
        let origin = find_screen(mtm).map_or(panel.frame().origin, |screen| {
            let area = screen.visibleFrame();
            NSPoint::new(
                area.origin.x + (area.size.width - size.width) / 2.0,
                area.origin.y + (area.size.height - size.height) / 2.0,
            )
        });
        panel.set_layout(NSRect::new(origin, size), false);
        remember_active_app(mtm);
        panel.makeKeyAndOrderFront(None);
        place_buttons(panel);
    });
}

/// Gives the panel the colors of the page.
pub fn set_dark(is_dark: bool) {
    // SAFETY: the names are constants of the system.
    let name = unsafe {
        if is_dark {
            NSAppearanceNameDarkAqua
        } else {
            NSAppearanceNameAqua
        }
    };
    with_panel(|panel| panel.setAppearance(NSAppearance::appearanceNamed(name).as_deref()));
}

/// Shows the dialog in the colors of the page.
#[tauri::command]
pub fn show_capture(is_dark: bool) {
    set_dark(is_dark);
    show();
}

/// Copies the picture to the clipboard.
///
/// - writes the PNG file, which contains the resolution of the screen
/// - closes the dialog
/// - returns a text of the error and keeps the dialog open if it fails
#[tauri::command]
pub fn copy_capture() -> Result<(), String> {
    let Some(data) = pending()
        .as_ref()
        .map(|screenshot| NSData::with_bytes(&screenshot.picture))
    else {
        return Ok(());
    };
    let pasteboard = NSPasteboard::generalPasteboard();
    pasteboard.clearContents();
    // SAFETY: the type is a constant of the system.
    if !pasteboard.setData_forType(Some(&data), unsafe { NSPasteboardTypePNG }) {
        return Err("the clipboard did not accept the picture".into());
    }
    close_capture();
    Ok(())
}

/// Hides or shows the contents of the panel and lets the pointer pass through it while it is hidden.
fn set_transparent(panel: &NSPanel, is_transparent: bool) {
    panel.setAlphaValue(if is_transparent { 0.0 } else { 1.0 });
    panel.setIgnoresMouseEvents(is_transparent);
}

/// Decides what happens to the dialog and its picture after a drag.
///
/// - accepted picture — closes the dialog, forgets the picture and leaves the active app as it is
/// - other result — shows the dialog in the same place and gives it the keyboard
/// - keeps the dialog closed if the user has closed it during the drag
fn finish_drag(is_accepted: bool) {
    PANEL.with(|cell| {
        let Some(panel) = cell.get() else {
            return;
        };
        if is_accepted {
            PREVIOUS_APP.take();
            panel.close();
        }
        set_transparent(panel, false);
        if !is_accepted && pending().is_some() {
            panel.makeKeyAndOrderFront(None);
        }
    });
}

/// Starts a drag of a file from the dialog and returns whether it has started.
///
/// - makes the dialog transparent when the drag begins
/// - sends whether another app has accepted the file when the drag ends
fn start_drag(file: &Path, sender: mpsc::Sender<bool>) -> bool {
    PANEL.with(|cell| {
        let page = cell
            .get()
            .and_then(|panel| panel.firstResponder())
            .and_then(|responder| responder.downcast::<NSView>().ok());
        page.is_some_and(|page| {
            let begin = || {
                with_panel(|panel| set_transparent(panel, true));
            };
            let end = move |is_accepted| {
                finish_drag(is_accepted);
                let _ = sender.send(is_accepted);
            };
            drag_out::start(&page, file, begin, end)
        })
    })
}

/// Lets the user drag the picture to another app and returns whether the app has accepted it.
///
/// - writes the picture to a temporary file and drags this file
/// - waits for the end of the drag
/// - keeps the file only if it was accepted
/// - does nothing without a picture or while a screenshot is being taken
fn drag(app: &AppHandle) -> Result<bool, Box<dyn Error>> {
    let Ok(_guard) = CAPTURING.try_lock() else {
        return Ok(false);
    };
    let Some(screenshot) = pending().clone() else {
        return Ok(false);
    };
    let file = dragged_files::create(&export::get_file_name(), &screenshot.picture)?;
    let path = file.path().to_owned();
    let (sender, receiver) = mpsc::channel();
    app.run_on_main_thread(move || {
        start_drag(&path, sender);
    })?;
    let is_accepted = receiver.recv().unwrap_or(false);
    if is_accepted {
        file.keep();
    }
    Ok(is_accepted)
}

/// Drags the picture to another app and returns a text of the error if it fails.
#[tauri::command(async)]
pub fn drag_capture(app: AppHandle) -> Result<bool, String> {
    drag(&app).map_err(|error| error.to_string())
}

/// Opens the picture in the editor and closes the dialog.
#[tauri::command]
pub fn open_capture(app: AppHandle) {
    let Some(url) = pending()
        .as_ref()
        .map(|screenshot| to_data_url(&screenshot.picture))
    else {
        return;
    };
    PREVIOUS_APP.take();
    close_capture();
    opened::deliver(&app, vec![url]);
}
