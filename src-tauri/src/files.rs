//! Writing of files that other code can read at any time.
//!
//! @see https://doc.rust-lang.org/std/fs/fn.rename.html

use std::{
    fs, io,
    path::{Path, PathBuf},
};

/// Ending of the name of a file that is being written.
const UNFINISHED_SUFFIX: &str = ".tmp";

/// Writes a file so that it is either complete or absent.
///
/// - writes the content to a neighboring file
/// - gives this file the final name
pub fn write_file(path: &Path, content: &[u8]) -> io::Result<()> {
    let mut name = path.as_os_str().to_owned();
    name.push(UNFINISHED_SUFFIX);
    let unfinished = PathBuf::from(name);
    fs::write(&unfinished, content)?;
    fs::rename(unfinished, path)
}
