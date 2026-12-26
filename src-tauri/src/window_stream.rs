//! Pictures of a window that arrive when its contents change.
//!
//! @see https://developer.apple.com/documentation/screencapturekit/scstream
//! @see https://developer.apple.com/documentation/screencapturekit/sccontentfilter/init(desktopindependentwindow:)
//! @see https://developer.apple.com/documentation/screencapturekit/scstreamconfiguration
//! @see https://developer.apple.com/documentation/screencapturekit/scscreenshotmanager
//! @see https://developer.apple.com/documentation/corevideo/cvpixelbufferlockbaseaddress(_:_:)

use std::{
    collections::VecDeque,
    error::Error,
    slice,
    sync::{Arc, Mutex, PoisonError, mpsc},
    time::{Duration, Instant},
};

use block2::RcBlock;
use dispatch2::{DispatchQueue, DispatchRetained};
use objc2::{
    AnyThread, DefinedClass, available, define_class, msg_send,
    rc::Retained,
    runtime::{NSObject, NSObjectProtocol, ProtocolObject},
};
use objc2_core_graphics::kCGColorSpaceSRGB;
use objc2_core_media::{CMSampleBuffer, CMTime};
use objc2_core_video::{
    CVPixelBuffer, CVPixelBufferGetBaseAddress, CVPixelBufferGetBytesPerRow,
    CVPixelBufferGetHeight, CVPixelBufferGetWidth, CVPixelBufferLockBaseAddress,
    CVPixelBufferLockFlags, CVPixelBufferUnlockBaseAddress, kCVPixelFormatType_32BGRA,
    kCVReturnSuccess,
};
use objc2_foundation::NSError;
use objc2_screen_capture_kit::{
    SCContentFilter, SCScreenshotManager, SCShareableContent, SCStream, SCStreamConfiguration,
    SCStreamDelegate, SCStreamOutput, SCStreamOutputType,
};

use crate::stitch::frame::Picture;

/// Largest number of pictures per second.
const RATE: i32 = 30;

/// Number of pictures that wait for the reader.
const QUEUE_SIZE: usize = 4;

/// Number of bytes of a pixel.
const PIXEL: usize = 4;

/// Longest time to wait for an answer of the system.
const TIMEOUT: Duration = Duration::from_secs(10);

/// Tells whether the system can capture a window continuously and without its shadow.
pub fn is_supported() -> bool {
    available!(macos = 14.0)
}

/// Pictures that wait for the reader, with the time since the start.
#[derive(Default)]
pub struct Queue(Mutex<VecDeque<(Picture, Duration)>>);

impl Queue {
    /// Adds a picture and returns whether the number of pictures has grown.
    ///
    /// - replaces the newest picture if the queue is full
    fn push(&self, picture: Picture, time: Duration) -> bool {
        let mut pictures = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        let is_full = pictures.len() == QUEUE_SIZE;
        if is_full {
            pictures.pop_back();
        }
        pictures.push_back((picture, time));
        !is_full
    }

    /// Returns the oldest picture.
    pub fn pop(&self) -> Option<(Picture, Duration)> {
        let mut pictures = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        pictures.pop_front()
    }
}

/// Event of the stream.
pub enum StreamEvent {
    /// The queue has one more picture.
    Picture,
    /// The system has stopped the stream.
    Stopped,
}

/// Function that receives the events of the stream.
type Listener = Box<dyn Fn(StreamEvent) + Send + Sync>;

/// Queue of the pictures and the listener of a stream.
struct Receiver {
    queue: Arc<Queue>,
    start: Instant,
    listener: Listener,
}

/// Copies the pixels of a system buffer without the gaps between the rows.
fn copy_picture(buffer: &CVPixelBuffer) -> Option<Picture> {
    let flags = CVPixelBufferLockFlags::ReadOnly;
    // SAFETY: the buffer is valid, and each lock is followed by an unlock with the same flags.
    if unsafe { CVPixelBufferLockBaseAddress(buffer, flags) } != kCVReturnSuccess {
        return None;
    }
    let (width, height) = (
        CVPixelBufferGetWidth(buffer),
        CVPixelBufferGetHeight(buffer),
    );
    let step = CVPixelBufferGetBytesPerRow(buffer);
    let start = CVPixelBufferGetBaseAddress(buffer).cast::<u8>();
    let picture = (!start.is_null() && step >= width * PIXEL).then(|| {
        let mut pixels = Vec::with_capacity(width * height * PIXEL);
        for y in 0..height {
            // SAFETY: the locked buffer has `height` rows of `step` bytes.
            pixels.extend_from_slice(unsafe {
                slice::from_raw_parts(start.add(y * step), width * PIXEL)
            });
        }
        Picture {
            width,
            height,
            pixels,
        }
    });
    // SAFETY: the buffer was locked above.
    unsafe { CVPixelBufferUnlockBaseAddress(buffer, flags) };
    picture
}

define_class!(
    /// Object that receives the pictures from the system.
    #[unsafe(super(NSObject))]
    #[name = "SontsaStreamOutput"]
    #[ivars = Receiver]
    struct StreamOutput;

    unsafe impl NSObjectProtocol for StreamOutput {}

    unsafe impl SCStreamOutput for StreamOutput {
        /// Adds a picture to the queue. The system also sends buffers without a picture when nothing changes.
        #[unsafe(method(stream:didOutputSampleBuffer:ofType:))]
        fn receive(&self, _stream: &SCStream, sample: &CMSampleBuffer, _kind: SCStreamOutputType) {
            // SAFETY: the system passes a valid buffer.
            let Some(buffer) = (unsafe { sample.image_buffer() }) else {
                return;
            };
            let Receiver {
                queue,
                start,
                listener,
            } = self.ivars();
            if let Some(picture) = copy_picture(&buffer)
                && queue.push(picture, start.elapsed())
            {
                listener(StreamEvent::Picture);
            }
        }
    }

    unsafe impl SCStreamDelegate for StreamOutput {
        /// Tells that the system has stopped the stream.
        #[unsafe(method(stream:didStopWithError:))]
        fn stop(&self, _stream: &SCStream, _error: &NSError) {
            (self.ivars().listener)(StreamEvent::Stopped);
        }
    }
);

/// Filter that is passed from the handler of the system to the thread that waits for it.
struct SharedFilter(Retained<SCContentFilter>);

// SAFETY: the handler gives up the filter, so only one thread uses it at a time.
unsafe impl Send for SharedFilter {}

/// Running stream of a window. It stops when it is dropped.
pub struct WindowStream {
    stream: Retained<SCStream>,
    output: Retained<StreamOutput>,
    _queue: DispatchRetained<DispatchQueue>,
}

impl Drop for WindowStream {
    /// Asks the system to stop the stream and keeps its objects until the end of this step.
    fn drop(&mut self) {
        let objects = (self.stream.clone(), self.output.clone());
        let handler = RcBlock::new(move |_error: *mut NSError| {
            let _ = &objects;
        });
        // SAFETY: the stream is running or is already stopped, and both are allowed.
        unsafe { self.stream.stopCaptureWithCompletionHandler(Some(&handler)) };
    }
}

/// Converts an error of the system.
fn to_error(error: *mut NSError) -> String {
    // SAFETY: the system passes a valid error or null.
    unsafe { error.as_ref() }.map_or_else(
        || "the system returned no result".into(),
        |error| error.localizedDescription().to_string(),
    )
}

/// Finds a window among the windows that can be captured.
fn find_filter(id: u32) -> Result<Retained<SCContentFilter>, Box<dyn Error>> {
    let (sender, receiver) = mpsc::channel();
    let handler = RcBlock::new(
        move |content: *mut SCShareableContent, error: *mut NSError| {
            // SAFETY: the system passes valid content or null.
            let filter = unsafe { content.as_ref() }
                .ok_or_else(|| to_error(error))
                .and_then(|content| {
                    // SAFETY: the content and its windows are valid during the call.
                    unsafe {
                        let windows = content.windows();
                        let window = windows.iter().find(|window| window.windowID() == id);
                        let window = window.ok_or("the window cannot be captured")?;
                        Ok(SharedFilter(
                            SCContentFilter::initWithDesktopIndependentWindow(
                                SCContentFilter::alloc(),
                                &window,
                            ),
                        ))
                    }
                });
            let _ = sender.send(filter);
        },
    );
    // SAFETY: the handler has the signature that the method expects.
    unsafe {
        SCShareableContent::getShareableContentExcludingDesktopWindows_onScreenWindowsOnly_completionHandler(
            true, false, &handler,
        );
    }
    Ok(receiver.recv_timeout(TIMEOUT)??.0)
}

/// Creates the settings of a stream with the given size of the pictures.
fn create_configuration((width, height): (usize, usize)) -> Retained<SCStreamConfiguration> {
    // SAFETY: the values are in the allowed ranges.
    unsafe {
        let configuration = SCStreamConfiguration::new();
        configuration.setWidth(width);
        configuration.setHeight(height);
        configuration.setMinimumFrameInterval(CMTime::new(1, RATE));
        configuration.setPixelFormat(kCVPixelFormatType_32BGRA);
        configuration.setColorSpaceName(kCGColorSpaceSRGB);
        configuration.setShowsCursor(false);
        configuration.setIgnoreShadowsSingleWindow(true);
        configuration
    }
}

/// Takes one picture of a window, or returns nothing if the system cannot do it.
fn take_picture(
    filter: &SCContentFilter,
    configuration: &SCStreamConfiguration,
) -> Option<Picture> {
    let (sender, receiver) = mpsc::channel();
    let handler = RcBlock::new(move |sample: *mut CMSampleBuffer, _error: *mut NSError| {
        // SAFETY: the system passes a valid buffer or null.
        let buffer = unsafe { sample.as_ref().and_then(|sample| sample.image_buffer()) };
        let _ = sender.send(buffer.and_then(|buffer| copy_picture(&buffer)));
    });
    // SAFETY: the handler has the signature that the method expects.
    unsafe {
        SCScreenshotManager::captureSampleBufferWithFilter_configuration_completionHandler(
            filter,
            configuration,
            Some(&handler),
        );
    }
    receiver.recv_timeout(TIMEOUT).ok().flatten()
}

impl WindowStream {
    /// Starts to capture a window.
    ///
    /// - finds the window by its id
    /// - takes a picture of the window before the start and returns it if the system allows it
    /// - puts the pictures into the queue and tells the listener about them
    /// - waits until the system starts the stream
    pub fn start(
        id: u32,
        size: (usize, usize),
        queue: Arc<Queue>,
        listener: impl Fn(StreamEvent) + Send + Sync + 'static,
    ) -> Result<(Self, Option<Picture>), Box<dyn Error>> {
        let filter = find_filter(id)?;
        let configuration = create_configuration(size);
        let original = take_picture(&filter, &configuration);
        let output = StreamOutput::alloc().set_ivars(Receiver {
            queue,
            start: Instant::now(),
            listener: Box::new(listener),
        });
        // SAFETY: the parent class has this initializer.
        let output: Retained<StreamOutput> = unsafe { msg_send![super(output), init] };
        let dispatch_queue = DispatchQueue::new("dev.sontsa.window-stream", None);
        let (sender, receiver) = mpsc::channel();
        // SAFETY: the stream keeps the filter and the settings, and `WindowStream` keeps the output.
        let stream = unsafe {
            let stream = SCStream::initWithFilter_configuration_delegate(
                SCStream::alloc(),
                &filter,
                &configuration,
                Some(ProtocolObject::from_ref(&*output)),
            );
            stream
                .addStreamOutput_type_sampleHandlerQueue_error(
                    ProtocolObject::from_ref(&*output),
                    SCStreamOutputType::Screen,
                    Some(&dispatch_queue),
                )
                .map_err(|error| error.localizedDescription().to_string())?;
            let handler = RcBlock::new(move |error: *mut NSError| {
                let _ = sender.send((!error.is_null()).then(|| to_error(error)));
            });
            stream.startCaptureWithCompletionHandler(Some(&handler));
            stream
        };
        let stream = Self {
            stream,
            output,
            _queue: dispatch_queue,
        };
        match receiver.recv_timeout(TIMEOUT)? {
            Some(error) => Err(error.into()),
            None => Ok((stream, original)),
        }
    }
}
