//! Joins pictures of a window that the user scrolls into one long picture.
//!
//! The modules do not depend on the operating system.

mod canvas;
mod crop;
mod frame;
mod patch;
mod png;
mod shift;
mod stitcher;

pub use frame::Picture;
pub use png::encode;
pub use stitcher::{Progress, Stitcher};
