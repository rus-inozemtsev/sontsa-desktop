//! Capture of a window that the user scrolls.
//!
//! @see https://developer.apple.com/documentation/screencapturekit
//! @see https://v2.tauri.app/develop/calling-rust/

use std::{
    error::Error,
    sync::{Arc, Mutex, MutexGuard, PoisonError, mpsc},
    time::Duration,
};

use tauri::AppHandle;

use crate::{
    capture_dialog,
    screenshot::{Screenshot, ScrollEnd},
    scroll_strip,
    stitch::{
        frame::Picture,
        png,
        stitcher::{Progress, Stitcher},
    },
    window_picker::{self, Selection},
    window_stream::{Queue, StreamEvent, WindowStream},
    windows,
};

/// Interval between the checks of the window while its contents do not change.
const CHECK_INTERVAL: Duration = Duration::from_millis(250);

/// Part of the window with the buttons, in which the system draws the mark of a recording, in points.
const BUTTONS_AREA: (f64, f64) = (160.0, 64.0);

/// Event of a running capture.
enum Event {
    Stream(StreamEvent),
    Finish,
    Cancel,
}

/// Channel to the running capture.
static SESSION: Mutex<Option<mpsc::Sender<Event>>> = Mutex::new(None);

/// Returns the channel to the running capture.
fn session() -> MutexGuard<'static, Option<mpsc::Sender<Event>>> {
    SESSION.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Sends an event to the running capture and returns whether there is one.
fn send(event: Event) -> bool {
    session()
        .as_ref()
        .is_some_and(|sender| sender.send(event).is_ok())
}

/// Finishes the running capture, or starts a new one.
pub fn toggle(app: &AppHandle) {
    if !send(Event::Finish) {
        capture_dialog::take(app, capture);
    }
}

/// Finishes the capture and keeps the picture.
#[tauri::command]
pub fn finish_scroll_capture() {
    send(Event::Finish);
}

/// Stops the capture and forgets the picture.
#[tauri::command]
pub fn cancel_scroll_capture() {
    send(Event::Cancel);
}

/// Pictures of a window that are joined while they arrive.
struct Recording<'a> {
    app: &'a AppHandle,
    selection: &'a Selection,
    /// Picture of the window without the mark of a recording.
    original: Option<Picture>,
    stitcher: Option<Stitcher>,
    progress: Progress,
}

impl Recording<'_> {
    /// Tells whether the window is open and has the same size.
    fn is_window_same(&self) -> bool {
        let Selection { window, .. } = self.selection;
        windows::find(window.id).is_some_and(|current| {
            let (size, initial) = (current.bounds.size, window.bounds.size);
            size.width == initial.width && size.height == initial.height
        })
    }

    /// Adds a picture and tells the strip when the place in the window is lost or found.
    fn add(&mut self, picture: Picture, time: Duration) -> Result<(), Box<dyn Error>> {
        let Some(stitcher) = &mut self.stitcher else {
            let scale = self.selection.scale;
            let mut stitcher = Stitcher::new(picture, time).ok_or("the window is too low")?;
            if let Some(original) = self.original.take() {
                let (width, height) = BUTTONS_AREA;
                let corner = ((width * scale) as usize, (height * scale) as usize);
                stitcher.restore_corner(&original, corner);
            }
            self.stitcher = Some(stitcher);
            return Ok(());
        };
        let progress = stitcher.push(picture, time);
        if (progress == Progress::Lost) != (self.progress == Progress::Lost) {
            scroll_strip::update(self.app, progress == Progress::Lost)?;
        }
        self.progress = progress;
        Ok(())
    }

    /// Creates the screenshot from the pictures.
    ///
    /// - without pictures of the stream — uses the picture that was taken before it
    /// - returns an error if there are no pictures
    fn finish(self, end: Option<ScrollEnd>) -> Result<Screenshot, Box<dyn Error>> {
        let stitcher = self
            .stitcher
            .or_else(|| Stitcher::new(self.original?, Duration::ZERO))
            .ok_or("the window gave no pictures")?;
        let picture = stitcher.finish();
        let is_lost = self.progress == Progress::Lost;
        Ok(Screenshot {
            picture: png::encode(&picture, self.selection.scale)?,
            is_scrolled: picture.is_scrolled,
            end: end.or(is_lost.then_some(ScrollEnd::Lost)),
        })
    }
}

/// Records the window until the end of the capture.
///
/// - shows the strip with the buttons after the start of the stream
/// - joins the pictures of the window while they arrive
/// - returns nothing if the user cancels the capture
/// - finishes when the user asks for it, when the size limit is reached and when the window is
///   closed or resized
fn record(
    app: &AppHandle,
    selection: &Selection,
    sender: &mpsc::Sender<Event>,
    receiver: &mpsc::Receiver<Event>,
) -> Result<Option<Screenshot>, Box<dyn Error>> {
    let Selection { window, scale } = selection;
    let size = (
        (window.bounds.size.width * scale).round() as usize,
        (window.bounds.size.height * scale).round() as usize,
    );
    let queue = Arc::new(Queue::default());
    let sender = sender.clone();
    let (stream, original) = WindowStream::start(window.id, size, queue.clone(), move |event| {
        let _ = sender.send(Event::Stream(event));
    })?;
    scroll_strip::open(app, window)?;
    let mut recording = Recording {
        app,
        selection,
        original,
        stitcher: None,
        progress: Progress::Following,
    };
    let end = loop {
        let event = receiver.recv_timeout(CHECK_INTERVAL);
        if matches!(event, Ok(Event::Cancel)) {
            return Ok(None);
        }
        if !recording.is_window_same() {
            break Some(ScrollEnd::Window);
        }
        match event {
            Ok(Event::Stream(StreamEvent::Picture)) => {
                if let Some((picture, time)) = queue.pop() {
                    recording.add(picture, time)?;
                }
                if recording.progress == Progress::Full {
                    break Some(ScrollEnd::Limit);
                }
            }
            Ok(Event::Finish | Event::Stream(StreamEvent::Stopped)) => break None,
            Ok(Event::Cancel) | Err(_) => {}
        }
    };
    drop(stream);
    scroll_strip::close(app)?;
    recording.finish(end).map(Some)
}

/// Lets the user select a window and scroll it, and returns the long picture.
///
/// - returns nothing if the user cancels the selection or the capture
fn capture(app: &AppHandle) -> Result<Option<Screenshot>, Box<dyn Error>> {
    let Some(selection) = window_picker::pick(app)? else {
        return Ok(None);
    };
    let (sender, receiver) = mpsc::channel();
    *session() = Some(sender.clone());
    let result = record(app, &selection, &sender, &receiver);
    session().take();
    if !matches!(result, Ok(Some(_))) {
        scroll_strip::close(app)?;
    }
    result
}
