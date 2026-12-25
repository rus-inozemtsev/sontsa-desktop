//! Passes new pictures to the editor: screenshots and the files that other programs open in the app.
//!
//! @see https://docs.rs/tauri/latest/tauri/enum.RunEvent.html#variant.Opened
//! @see https://v2.tauri.app/develop/calling-frontend/#event-system

use std::{error::Error, fs, path::Path, sync::Mutex, thread};

use tauri::{AppHandle, Emitter, Manager, State, Url};

use crate::{focus_main_window, screenshot::to_data_url};

/// Name of the directory with the pictures of the browser extension. The app deletes them after it reads them.
pub const BROWSER_DIRECTORY: &str = "sontsa-browser-pictures";

/// Event that tells the editor that there are new pictures.
const OPENED_EVENT: &str = "pictures-opened";

/// First bytes of a PNG file.
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

/// Pictures that the editor has not taken yet, as data URLs.
#[derive(Default)]
pub struct OpenedPictures(Mutex<Vec<String>>);

/// Reads a picture.
///
/// - deletes the file if it came from the browser extension
/// - returns an error if the file is not a PNG picture
fn read_picture(path: &Path) -> Result<String, Box<dyn Error>> {
    let picture = fs::read(path)?;
    let is_from_browser = path
        .parent()
        .is_some_and(|directory| directory.ends_with(BROWSER_DIRECTORY));
    if is_from_browser {
        fs::remove_file(path)?;
    }
    if !picture.starts_with(PNG_SIGNATURE) {
        return Err("the file is not a PNG picture".into());
    }
    Ok(to_data_url(&picture))
}

/// Passes pictures to the editor.
///
/// - keeps the data URLs until the editor takes them
/// - tells the editor about them and brings the main window to the front
pub fn deliver(app: &AppHandle, pictures: Vec<String>) {
    app.state::<OpenedPictures>()
        .0
        .lock()
        .unwrap()
        .extend(pictures);
    if let Err(error) = app.emit(OPENED_EVENT, ()) {
        eprintln!("Failed to notify the editor: {error}");
    }
    focus_main_window(app);
}

/// Passes the opened files to the editor.
///
/// - reads the files on a background thread
/// - logs an error if a file cannot be read
pub fn receive(app: &AppHandle, urls: Vec<Url>) {
    let app = app.clone();
    thread::spawn(move || {
        let mut pictures = Vec::new();
        for url in urls {
            let picture = url
                .to_file_path()
                .map_err(|()| "the address is not a file".into())
                .and_then(|path| read_picture(&path));
            match picture {
                Ok(picture) => pictures.push(picture),
                Err(error) => eprintln!("Failed to open a picture: {error}"),
            }
        }
        deliver(&app, pictures);
    });
}

/// Returns the pictures that the editor has not taken yet and forgets them.
#[tauri::command]
pub fn take_opened_pictures(pictures: State<'_, OpenedPictures>) -> Vec<String> {
    std::mem::take(&mut *pictures.0.lock().unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deletes_only_the_pictures_of_the_browser() {
        let directory = tempfile::tempdir().unwrap();
        let browser = directory.path().join(BROWSER_DIRECTORY);
        fs::create_dir(&browser).unwrap();
        let received = browser.join("a.png");
        let own = directory.path().join("a.png");
        for path in [&received, &own] {
            fs::write(path, PNG_SIGNATURE).unwrap();
            assert!(read_picture(path).unwrap().starts_with("data:image/png"));
        }
        assert!(!received.exists());
        assert!(own.exists());
    }

    #[test]
    fn rejects_other_files() {
        let file = tempfile::NamedTempFile::new().unwrap();
        fs::write(file.path(), "text").unwrap();
        assert!(read_picture(file.path()).is_err());
    }
}
