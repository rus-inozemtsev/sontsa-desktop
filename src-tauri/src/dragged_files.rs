//! Temporary files with the pictures that the user drags to other apps.
//!
//! @see https://docs.rs/tempfile/latest/tempfile/struct.TempDir.html

use std::{
    env, fs, io,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    time::{Duration, SystemTime},
};

use tempfile::TempDir;

/// Name of the folder that contains the files, inside the temporary folder of the user.
const FOLDER_NAME: &str = "sontsa-dragged-pictures";

/// Time during which another app can read an accepted file.
const RETENTION: Duration = Duration::from_secs(24 * 60 * 60);

/// Permissions of a folder that only the user can open.
const PRIVATE: u32 = 0o700;

/// File in a folder of its own. It is deleted together with the folder unless it is kept.
pub struct DraggedFile {
    folder: TempDir,
    path: PathBuf,
}

impl DraggedFile {
    /// Returns the path of the file.
    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Leaves the file on the disk until the next cleanup after its retention period.
    pub fn keep(self) {
        let _ = self.folder.keep();
    }
}

/// Returns the folder that contains the files.
fn get_root() -> PathBuf {
    env::temp_dir().join(FOLDER_NAME)
}

/// Writes a file inside the given folder.
///
/// - creates a folder that only the user can open
/// - writes the content to a file with the given name
fn create_in(root: &Path, name: &str, content: &[u8]) -> io::Result<DraggedFile> {
    fs::create_dir_all(root)?;
    let folder = tempfile::Builder::new()
        .prefix("")
        .permissions(fs::Permissions::from_mode(PRIVATE))
        .tempdir_in(root)?;
    let path = folder.path().join(name);
    fs::write(&path, content)?;
    Ok(DraggedFile { folder, path })
}

/// Deletes a folder if it was changed before the given time.
fn clean_folder(entry: io::Result<fs::DirEntry>, time: SystemTime) -> io::Result<()> {
    let entry = entry?;
    let metadata = entry.metadata()?;
    if metadata.is_dir() && metadata.modified()? < time {
        fs::remove_dir_all(entry.path())?;
    }
    Ok(())
}

/// Deletes the folders inside the given one that were changed before the given time.
///
/// - does nothing if the given folder does not exist
/// - logs an error for each folder that cannot be deleted and continues with the next one
fn clean_in(root: &Path, time: SystemTime) -> io::Result<()> {
    let entries = match fs::read_dir(root) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(()),
        entries => entries?,
    };
    for entry in entries {
        if let Err(error) = clean_folder(entry, time) {
            eprintln!("Failed to delete an old dragged picture: {error}");
        }
    }
    Ok(())
}

/// Writes a picture to a new temporary file with the given name.
pub fn create(name: &str, picture: &[u8]) -> io::Result<DraggedFile> {
    create_in(&get_root(), name, picture)
}

/// Deletes the files whose retention period has expired and logs an error if it fails.
pub fn clean() {
    if let Err(error) = clean_in(&get_root(), SystemTime::now() - RETENTION) {
        eprintln!("Failed to find the old dragged pictures: {error}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_picture_to_a_private_folder() {
        let root = tempfile::tempdir().unwrap();
        let file = create_in(root.path(), "a.png", b"png").unwrap();
        assert_eq!(file.path().file_name().unwrap(), "a.png");
        assert_eq!(fs::read(file.path()).unwrap(), b"png");
        let folder = fs::metadata(file.path().parent().unwrap()).unwrap();
        assert_eq!(folder.permissions().mode() & 0o777, PRIVATE);
    }

    #[test]
    fn deletes_a_file_that_is_not_kept() {
        let root = tempfile::tempdir().unwrap();
        drop(create_in(root.path(), "a.png", b"a").unwrap());
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
        create_in(root.path(), "b.png", b"b").unwrap().keep();
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
    }

    #[test]
    fn cleans_only_old_folders() {
        let root = tempfile::tempdir().unwrap();
        create_in(root.path(), "a.png", b"a").unwrap().keep();
        let changed = SystemTime::now();
        clean_in(root.path(), changed - RETENTION).unwrap();
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 1);
        clean_in(root.path(), changed + RETENTION).unwrap();
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
        clean_in(&root.path().join("missing"), changed).unwrap();
    }
}
