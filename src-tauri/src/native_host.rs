//! Receives pictures of the browser extension and opens them in the app.
//! Google Chrome starts the executable of the app for each message.
//!
//! @see https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging
//! @see https://ss64.com/mac/open.html

use std::{
    env,
    error::Error,
    fs::{self, File, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    process::Command,
    time::{Duration, SystemTime},
};

use base64::{Engine, prelude::BASE64_STANDARD};
use serde::Deserialize;
use serde_json::json;
use tauri::AppHandle;

use crate::opened;

/// Name of the app for the extension. It is also the identifier of the app.
const NAME: &str = "dev.sontsa.desktop";

/// Address of the extension. Its identifier follows from the key in the manifest of the extension.
const EXTENSION_ORIGIN: &str = "chrome-extension://pabccbbphbcfgkilgdamgachfeonhldc/";

/// Directory of Google Chrome in the home directory.
const CHROME_DIRECTORY: &str = "Library/Application Support/Google/Chrome";

/// Directory where Google Chrome looks for the apps that extensions can call.
const HOSTS_DIRECTORY: &str = "NativeMessagingHosts";

/// Part of the path of an app that macOS runs from a temporary place.
const TRANSLOCATION: &str = "/AppTranslocation/";

/// Largest size of a message in bytes.
const MAX_MESSAGE_SIZE: u32 = 64 * 1024 * 1024;

/// Age after which an unfinished picture is deleted.
const MAX_AGE: Duration = Duration::from_secs(60 * 60);

/// Length of the identifier of a picture.
const ID_LENGTH: usize = 36;

/// Message of the extension.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Message {
    /// Adds the next part of a picture.
    Add {
        id: String,
        offset: u64,
        data: String,
    },
    /// Opens a complete picture in the app.
    Open { id: String },
}

/// Finds the bundle that contains an executable.
fn find_bundle(executable: &Path) -> Option<&Path> {
    executable
        .ancestors()
        .find(|path| path.extension().is_some_and(|extension| extension == "app"))
}

/// Tells Google Chrome where this app is.
///
/// - skips a build with another identifier, a build outside of an app bundle, and an app in a temporary place
/// - writes the description of the app if it has changed
pub fn register(app: &AppHandle) -> Result<(), Box<dyn Error>> {
    if app.config().identifier != NAME {
        return Ok(());
    }
    let executable = env::current_exe()?;
    let path = executable.to_string_lossy();
    if find_bundle(&executable).is_none() || path.contains(TRANSLOCATION) {
        return Ok(());
    }
    let chrome = env::home_dir()
        .ok_or("there is no home directory")?
        .join(CHROME_DIRECTORY);
    if !chrome.exists() {
        return Ok(());
    }
    let manifest = json!({
        "name": NAME,
        "description": "Sontsa screenshot app",
        "path": path,
        "type": "stdio",
        "allowed_origins": [EXTENSION_ORIGIN],
    });
    let text = serde_json::to_string_pretty(&manifest)?;
    let directory = chrome.join(HOSTS_DIRECTORY);
    let file = directory.join(format!("{NAME}.json"));
    if fs::read_to_string(&file).is_ok_and(|current| current == text) {
        return Ok(());
    }
    fs::create_dir_all(&directory)?;
    fs::write(&file, text)?;
    Ok(())
}

/// Checks that Chrome started this process for the extension.
pub fn is_requested() -> bool {
    env::args().nth(1).as_deref() == Some(EXTENSION_ORIGIN)
}

/// Reads a message of Chrome, which starts with its size.
fn read_message(input: &mut impl Read) -> Result<Message, Box<dyn Error>> {
    let mut size = [0; 4];
    input.read_exact(&mut size)?;
    let size = u32::from_ne_bytes(size);
    if size > MAX_MESSAGE_SIZE {
        return Err("the message is too large".into());
    }
    let mut message = vec![0; size as usize];
    input.read_exact(&mut message)?;
    Ok(serde_json::from_slice(&message)?)
}

/// Sends a message to Chrome.
fn write_message(output: &mut impl Write, message: &[u8]) -> io::Result<()> {
    output.write_all(&(message.len() as u32).to_ne_bytes())?;
    output.write_all(message)?;
    output.flush()
}

/// Returns the path of a picture. The identifier can contain only hexadecimal digits and hyphens.
fn picture_path(directory: &Path, id: &str) -> Result<PathBuf, Box<dyn Error>> {
    let is_valid = id.len() == ID_LENGTH
        && id
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit() || byte == b'-');
    if !is_valid {
        return Err("the identifier of the picture is wrong".into());
    }
    Ok(directory.join(format!("{id}.png")))
}

/// Deletes the pictures that were not finished.
fn delete_old_pictures(directory: &Path) -> io::Result<()> {
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        let age = SystemTime::now().duration_since(entry.metadata()?.modified()?);
        if age.is_ok_and(|age| age > MAX_AGE) {
            fs::remove_file(entry.path())?;
        }
    }
    Ok(())
}

/// Adds a part to a picture.
///
/// - the first part — deletes old pictures and creates the file
/// - another part — checks that the previous parts are complete
fn add_part(directory: &Path, id: &str, offset: u64, data: &str) -> Result<(), Box<dyn Error>> {
    let path = picture_path(directory, id)?;
    let part = BASE64_STANDARD.decode(data)?;
    let mut file = if offset == 0 {
        fs::create_dir_all(directory)?;
        delete_old_pictures(directory)?;
        File::create_new(&path)?
    } else {
        OpenOptions::new().append(true).open(&path)?
    };
    if file.metadata()?.len() != offset {
        return Err("a part of the picture is missing".into());
    }
    file.write_all(&part)?;
    Ok(())
}

/// Opens a picture in this app, which starts if it is not running.
fn open_picture(directory: &Path, id: &str) -> Result<(), Box<dyn Error>> {
    let path = picture_path(directory, id)?;
    let executable = env::current_exe()?;
    let bundle = find_bundle(&executable).ok_or("the app has no bundle")?;
    let status = Command::new("/usr/bin/open")
        .arg("-a")
        .arg(bundle)
        .arg(path)
        .status()?;
    if status.success() {
        Ok(())
    } else {
        Err("the app did not open".into())
    }
}

/// Answers one message of the extension.
pub fn run() -> Result<(), Box<dyn Error>> {
    let directory = env::temp_dir().join(opened::BROWSER_DIRECTORY);
    let message = read_message(&mut io::stdin().lock())?;
    let result = match message {
        Message::Add { id, offset, data } => add_part(&directory, &id, offset, &data),
        Message::Open { id } => open_picture(&directory, &id),
    };
    let answer = match result {
        Ok(()) => json!({ "Ok": "done" }),
        Err(error) => {
            eprintln!("Failed to receive a picture: {error}");
            json!({ "Err": "failed" })
        }
    };
    write_message(&mut io::stdout().lock(), answer.to_string().as_bytes())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "01234567-89ab-cdef-0123-456789abcdef";

    #[test]
    fn reads_a_message() {
        let text = br#"{"type":"open","id":"1"}"#;
        let mut input = (text.len() as u32).to_ne_bytes().to_vec();
        input.extend_from_slice(text);
        let message = read_message(&mut input.as_slice()).unwrap();
        assert!(matches!(message, Message::Open { id } if id == "1"));
    }

    #[test]
    fn rejects_a_large_message() {
        let input = u32::MAX.to_ne_bytes();
        assert!(read_message(&mut input.as_slice()).is_err());
    }

    #[test]
    fn joins_the_parts_in_order() {
        let directory = tempfile::tempdir().unwrap();
        let add = |offset, text: &str| {
            add_part(directory.path(), ID, offset, &BASE64_STANDARD.encode(text))
        };
        add(0, "one").unwrap();
        assert!(add(4, "three").is_err());
        assert!(add(0, "again").is_err());
        add(3, "two").unwrap();
        let path = picture_path(directory.path(), ID).unwrap();
        assert_eq!(fs::read(path).unwrap(), b"onetwo");
    }

    #[test]
    fn rejects_a_path_instead_of_an_identifier() {
        let directory = Path::new("/tmp");
        assert!(picture_path(directory, "../../../../../../../etc/hosts/a/b/c").is_err());
        assert!(picture_path(directory, "").is_err());
    }
}
