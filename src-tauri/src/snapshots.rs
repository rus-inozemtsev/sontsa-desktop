//! Keeps the pictures of the canvas on the computer. Each picture has its own directory with the source images,
//! the file with the shapes and a thumbnail.
//!
//! @see https://v2.tauri.app/develop/calling-rust/#accessing-raw-request
//! @see https://v2.tauri.app/develop/calling-rust/#returning-array-buffers
//! @see https://docs.rs/tauri/latest/tauri/path/struct.PathResolver.html#method.app_local_data_dir
//! @see https://docs.rs/image-webp/latest/image_webp/struct.WebPEncoder.html
//! @see https://docs.rs/chrono/latest/chrono/struct.DateTime.html#method.parse_from_rfc3339

use std::{
    collections::HashSet,
    error::Error,
    ffi::OsStr,
    fs, io,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use chrono::{DateTime, Duration, Local};
use image_webp::{ColorType, WebPEncoder};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{
    AppHandle, Manager,
    image::Image,
    ipc::{InvokeBody, Request, Response},
};

/// Name of the directory with the pictures.
const DIRECTORY: &str = "snapshots";

/// Name of the directory with the deleted pictures that can be restored.
const DELETED_DIRECTORY: &str = "deleted-snapshots";

/// Name of the file with the shapes and the properties of a picture.
const MARKS_FILE: &str = "marks.json";

/// Name of the file with the thumbnail of a picture.
const THUMBNAIL_FILE: &str = "thumb.webp";

/// Name of the file with the retention period.
const RETENTION_FILE: &str = "snapshots.json";

/// Name of the first source image without the extension.
const FIRST_IMAGE: &str = "original";

/// Ending of the name of a file that is being written.
const UNFINISHED_SUFFIX: &str = ".tmp";

/// Format of the directory name of a picture.
const ID_FORMAT: &str = "%Y-%m-%d_%H-%M-%S";

/// Version of the format of the file with the shapes.
const FORMAT_VERSION: u32 = 1;

/// Retention period that is used until the user changes it, in days.
const DEFAULT_RETENTION: u32 = 30;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

/// Properties of a picture in the file with its shapes.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Properties {
    version: u32,
    created_at: String,
    updated_at: String,
    #[serde(default)]
    link: Option<String>,
    #[serde(default)]
    link_expires_at: Option<String>,
    #[serde(default)]
    is_pinned: bool,
}

/// Content of the file with the shapes of a picture.
#[derive(Serialize, Deserialize)]
struct Marks {
    #[serde(flatten)]
    properties: Properties,
    shapes: Value,
}

/// Description of a picture for the interface.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    id: String,
    created_at: String,
    link: Option<String>,
    link_expires_at: Option<String>,
    is_pinned: bool,
    thumbnail: Option<Thumbnail>,
}

/// Path of a thumbnail and the time of its last change.
#[derive(Serialize)]
struct Thumbnail {
    path: PathBuf,
    version: u64,
}

/// Retention period in days. No value keeps the pictures without a time limit.
#[derive(Serialize, Deserialize)]
struct Retention {
    days: Option<u32>,
}

/// Directories with the pictures and with the deleted pictures.
struct Storage {
    pictures: PathBuf,
    deleted: PathBuf,
}

/// Writes a file so that it is either complete or absent.
fn write_file(path: &Path, content: &[u8]) -> io::Result<()> {
    let mut name = path.as_os_str().to_owned();
    name.push(UNFINISHED_SUFFIX);
    let unfinished = PathBuf::from(name);
    fs::write(&unfinished, content)?;
    fs::rename(unfinished, path)
}

/// Checks that an identifier contains only the characters of a directory name of a picture.
fn check_id(id: &str) -> Result<&str> {
    let is_valid = !id.is_empty()
        && id
            .bytes()
            .all(|byte| byte.is_ascii_digit() || byte == b'-' || byte == b'_');
    if is_valid {
        Ok(id)
    } else {
        Err("the identifier of the picture is wrong".into())
    }
}

/// Checks that a file name consists of a simple name and an extension.
fn check_image_name(name: &str) -> Result<&str> {
    let is_simple = |part: &str| {
        !part.is_empty()
            && part
                .bytes()
                .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
    };
    match name.split_once('.') {
        Some((stem, extension)) if is_simple(stem) && is_simple(extension) => Ok(name),
        _ => Err("the name of the image is wrong".into()),
    }
}

impl Storage {
    /// Selects the directories inside the data directory of the app.
    fn new(root: &Path) -> Self {
        Self {
            pictures: root.join(DIRECTORY),
            deleted: root.join(DELETED_DIRECTORY),
        }
    }

    /// Returns the directory of a picture.
    fn path(&self, id: &str) -> Result<PathBuf> {
        Ok(self.pictures.join(check_id(id)?))
    }

    /// Reads the shapes and the properties of a picture.
    fn read(&self, id: &str) -> Result<Marks> {
        Ok(serde_json::from_slice(&fs::read(
            self.path(id)?.join(MARKS_FILE),
        )?)?)
    }

    /// Reads the shapes of a picture and rejects a format of a newer version of the app.
    fn read_shapes(&self, id: &str) -> Result<Value> {
        let marks = self.read(id)?;
        if marks.properties.version > FORMAT_VERSION {
            return Err("a newer version of Sontsa saved this picture".into());
        }
        Ok(marks.shapes)
    }

    /// Reads the description of a picture.
    fn describe(&self, id: &str) -> Result<Snapshot> {
        let directory = self.path(id)?;
        let properties: Properties =
            serde_json::from_slice(&fs::read(directory.join(MARKS_FILE))?)?;
        let path = directory.join(THUMBNAIL_FILE);
        let changed = fs::metadata(&path).and_then(|metadata| metadata.modified());
        let thumbnail = changed.ok().map(|time| Thumbnail {
            path,
            version: time
                .duration_since(UNIX_EPOCH)
                .map_or(0, |time| time.as_millis() as u64),
        });
        Ok(Snapshot {
            id: id.into(),
            created_at: properties.created_at,
            link: properties.link,
            link_expires_at: properties.link_expires_at,
            is_pinned: properties.is_pinned,
            thumbnail,
        })
    }

    /// Returns the identifiers of all pictures.
    fn ids(&self) -> Result<Vec<String>> {
        let entries = match fs::read_dir(&self.pictures) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
            entries => entries?,
        };
        let mut ids = Vec::new();
        for entry in entries {
            if let Ok(name) = entry?.file_name().into_string()
                && check_id(&name).is_ok()
            {
                ids.push(name);
            }
        }
        Ok(ids)
    }

    /// Describes all pictures and logs an error for each one that cannot be read.
    fn list(&self) -> Result<Vec<Snapshot>> {
        let describe = |id: String| match self.describe(&id) {
            Ok(snapshot) => Some(snapshot),
            Err(error) => {
                eprintln!("Failed to read the picture {id}: {error}");
                None
            }
        };
        Ok(self.ids()?.into_iter().filter_map(describe).collect())
    }

    /// Creates the directory of a new picture.
    ///
    /// - names the directory after the current time
    /// - adds a number to the name if it is taken, also by a deleted picture
    /// - returns the identifier of the picture
    fn create(&self) -> Result<String> {
        fs::create_dir_all(&self.pictures)?;
        let name = Local::now().format(ID_FORMAT).to_string();
        let mut id = name.clone();
        let mut number = 1;
        loop {
            if !self.deleted.join(&id).exists() {
                match fs::create_dir(self.pictures.join(&id)) {
                    Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
                    result => {
                        result?;
                        return Ok(id);
                    }
                }
            }
            number += 1;
            id = format!("{name}-{number}");
        }
    }

    /// Writes a new source image.
    ///
    /// - finds the first name that no other image of the picture has
    /// - writes the image and returns the name of its file
    fn save_image(&self, id: &str, extension: &str, image: &[u8]) -> Result<String> {
        let directory = self.path(id)?;
        let mut stems = HashSet::new();
        for entry in fs::read_dir(&directory)? {
            if let Some(stem) = entry?.path().file_stem() {
                stems.insert(stem.to_owned());
            }
        }
        let mut stem = FIRST_IMAGE.to_owned();
        let mut number = 1;
        while stems.contains(OsStr::new(&stem)) {
            number += 1;
            stem = format!("image-{number}");
        }
        let name = format!("{stem}.{extension}");
        write_file(&directory.join(check_image_name(&name)?), image)?;
        Ok(name)
    }

    /// Reads a source image.
    fn read_image(&self, id: &str, name: &str) -> Result<Vec<u8>> {
        Ok(fs::read(self.path(id)?.join(check_image_name(name)?))?)
    }

    /// Writes the shapes and the properties of a picture and returns its description.
    fn write(&self, id: &str, marks: &Marks) -> Result<Snapshot> {
        write_file(
            &self.path(id)?.join(MARKS_FILE),
            &serde_json::to_vec_pretty(marks)?,
        )?;
        self.describe(id)
    }

    /// Replaces the shapes of a picture.
    ///
    /// - first save — sets the initial properties
    /// - otherwise — keeps the properties and changes the time of the last change
    /// - returns the description of the picture
    fn save_shapes(&self, id: &str, shapes: Value) -> Result<Snapshot> {
        let now = Local::now().to_rfc3339();
        let properties = if self.path(id)?.join(MARKS_FILE).exists() {
            Properties {
                version: FORMAT_VERSION,
                updated_at: now,
                ..self.read(id)?.properties
            }
        } else {
            Properties {
                version: FORMAT_VERSION,
                created_at: now.clone(),
                updated_at: now,
                link: None,
                link_expires_at: None,
                is_pinned: false,
            }
        };
        self.write(id, &Marks { properties, shapes })
    }

    /// Changes the properties of a picture and returns its description.
    fn change(&self, id: &str, change: impl FnOnce(&mut Properties)) -> Result<Snapshot> {
        let mut marks = self.read(id)?;
        change(&mut marks.properties);
        self.write(id, &marks)
    }

    /// Converts a PNG thumbnail to WebP, writes it and returns the description of the picture.
    fn save_thumbnail(&self, id: &str, picture: &[u8]) -> Result<Snapshot> {
        let image = Image::from_bytes(picture)?;
        let mut thumbnail = Vec::new();
        WebPEncoder::new(&mut thumbnail).encode(
            image.rgba(),
            image.width(),
            image.height(),
            ColorType::Rgba8,
        )?;
        write_file(&self.path(id)?.join(THUMBNAIL_FILE), &thumbnail)?;
        self.describe(id)
    }

    /// Moves a picture to the deleted ones.
    fn delete(&self, id: &str) -> Result<()> {
        let path = self.path(id)?;
        fs::create_dir_all(&self.deleted)?;
        fs::rename(path, self.deleted.join(id))?;
        Ok(())
    }

    /// Returns a deleted picture to its place and describes it.
    fn restore(&self, id: &str) -> Result<Snapshot> {
        let path = self.path(id)?;
        fs::rename(self.deleted.join(id), path)?;
        self.describe(id)
    }

    /// Erases the deleted pictures.
    fn purge(&self) -> Result<()> {
        match fs::remove_dir_all(&self.deleted) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
            result => Ok(result?),
        }
    }

    /// Tells whether a picture has not changed since a moment and is not pinned.
    ///
    /// - reads the time of the last change from the file with the shapes
    /// - if there is no such file — uses the time of the directory
    fn is_expired(&self, id: &str, limit: DateTime<Local>) -> Result<bool> {
        let directory = self.path(id)?;
        let marks = directory.join(MARKS_FILE);
        if !marks.exists() {
            return Ok(DateTime::<Local>::from(fs::metadata(directory)?.modified()?) < limit);
        }
        let properties: Properties = serde_json::from_slice(&fs::read(marks)?)?;
        let updated_at = DateTime::parse_from_rfc3339(&properties.updated_at)?;
        Ok(!properties.is_pinned && updated_at < limit)
    }

    /// Erases the expired pictures except for the open one and logs an error for each one that cannot be erased.
    fn clean(&self, limit: DateTime<Local>, open_id: Option<&str>) -> Result<()> {
        for id in self.ids()? {
            if open_id == Some(id.as_str()) {
                continue;
            }
            let result = self.is_expired(&id, limit).and_then(|is_expired| {
                if is_expired {
                    fs::remove_dir_all(self.pictures.join(&id))?;
                }
                Ok(())
            });
            if let Err(error) = result {
                eprintln!("Failed to clean the picture {id}: {error}");
            }
        }
        Ok(())
    }
}

/// Reads the retention period and returns the default one if it was never changed.
fn read_retention(path: &Path) -> Result<Option<u32>> {
    match fs::read(path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Some(DEFAULT_RETENTION)),
        content => Ok(serde_json::from_slice::<Retention>(&content?)?.days),
    }
}

/// Returns the path of the file with the retention period.
fn retention_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join(RETENTION_FILE))
}

/// Runs an action with the pictures of the app and returns a text of the error if it fails.
fn run<T>(
    app: &AppHandle,
    action: impl FnOnce(&Storage) -> Result<T>,
) -> std::result::Result<T, String> {
    app.path()
        .app_local_data_dir()
        .map_err(Into::into)
        .and_then(|root| action(&Storage::new(&root)))
        .map_err(|error| error.to_string())
}

/// Returns a header of a request.
fn get_header<'a>(request: &'a Request<'_>, name: &str) -> Result<&'a str> {
    let value = request.headers().get(name).ok_or("a header is missing")?;
    Ok(value.to_str()?)
}

/// Returns the bytes that a request contains.
fn get_bytes<'a>(request: &'a Request<'_>) -> Result<&'a [u8]> {
    match request.body() {
        InvokeBody::Raw(bytes) => Ok(bytes),
        InvokeBody::Json(_) => Err("the picture must be sent as raw bytes".into()),
    }
}

/// Erases the pictures that were deleted before the start of the app.
pub fn start(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        if let Err(error) = run(&app, Storage::purge) {
            eprintln!("Failed to erase the deleted pictures: {error}");
        }
    });
}

/// Returns the descriptions of all pictures.
#[tauri::command(async)]
pub fn list_snapshots(app: AppHandle) -> std::result::Result<Vec<Snapshot>, String> {
    run(&app, Storage::list)
}

/// Creates a picture and returns its identifier.
#[tauri::command(async)]
pub fn create_snapshot(app: AppHandle) -> std::result::Result<String, String> {
    run(&app, Storage::create)
}

/// Returns the shapes of a picture.
#[tauri::command(async)]
pub fn read_snapshot(app: AppHandle, id: &str) -> std::result::Result<Value, String> {
    run(&app, |storage| storage.read_shapes(id))
}

/// Returns the bytes of a source image.
#[tauri::command(async)]
pub fn read_snapshot_image(
    app: AppHandle,
    id: &str,
    name: &str,
) -> std::result::Result<Response, String> {
    run(&app, |storage| storage.read_image(id, name)).map(Response::new)
}

/// Saves the shapes of a picture.
#[tauri::command(async)]
pub fn save_snapshot(
    app: AppHandle,
    id: &str,
    shapes: Value,
) -> std::result::Result<Snapshot, String> {
    run(&app, |storage| storage.save_shapes(id, shapes))
}

/// Saves a source image and returns the name of its file. The headers contain the identifier of the picture and the extension of the file.
#[tauri::command(async)]
pub fn save_snapshot_image(
    app: AppHandle,
    request: Request<'_>,
) -> std::result::Result<String, String> {
    run(&app, |storage| {
        let id = get_header(&request, "snapshot-id")?;
        let extension = get_header(&request, "image-extension")?;
        storage.save_image(id, extension, get_bytes(&request)?)
    })
}

/// Saves a thumbnail. The header contains the identifier of the picture.
#[tauri::command(async)]
pub fn save_snapshot_thumbnail(
    app: AppHandle,
    request: Request<'_>,
) -> std::result::Result<Snapshot, String> {
    run(&app, |storage| {
        let id = get_header(&request, "snapshot-id")?;
        storage.save_thumbnail(id, get_bytes(&request)?)
    })
}

/// Remembers the link to a shared picture and the time when it stops working.
#[tauri::command(async)]
pub fn set_snapshot_link(
    app: AppHandle,
    id: &str,
    link: String,
    expires_at: Option<String>,
) -> std::result::Result<Snapshot, String> {
    run(&app, |storage| {
        storage.change(id, |properties| {
            properties.link = Some(link);
            properties.link_expires_at = expires_at;
        })
    })
}

/// Pins or unpins a picture. An unpinned picture starts a new retention period.
#[tauri::command(async)]
pub fn set_snapshot_pinned(
    app: AppHandle,
    id: &str,
    is_pinned: bool,
) -> std::result::Result<Snapshot, String> {
    run(&app, |storage| {
        storage.change(id, |properties| {
            properties.is_pinned = is_pinned;
            properties.updated_at = Local::now().to_rfc3339();
        })
    })
}

/// Deletes a picture so that it can be restored.
#[tauri::command(async)]
pub fn delete_snapshot(app: AppHandle, id: &str) -> std::result::Result<(), String> {
    run(&app, |storage| storage.delete(id))
}

/// Restores a deleted picture.
#[tauri::command(async)]
pub fn restore_snapshot(app: AppHandle, id: &str) -> std::result::Result<Snapshot, String> {
    run(&app, |storage| storage.restore(id))
}

/// Erases the deleted pictures.
#[tauri::command(async)]
pub fn purge_snapshots(app: AppHandle) -> std::result::Result<(), String> {
    run(&app, Storage::purge)
}

/// Erases the pictures whose retention period has expired, except for the open one.
#[tauri::command(async)]
pub fn clean_snapshots(app: AppHandle, open_id: Option<&str>) -> std::result::Result<(), String> {
    run(&app, |storage| {
        let Some(days) = read_retention(&retention_path(&app)?)? else {
            return Ok(());
        };
        storage.clean(Local::now() - Duration::days(days.into()), open_id)
    })
}

/// Returns the retention period in days, or nothing if there is no time limit.
#[tauri::command(async)]
pub fn get_snapshot_retention(app: AppHandle) -> std::result::Result<Option<u32>, String> {
    run(&app, |_| read_retention(&retention_path(&app)?))
}

/// Changes the retention period.
#[tauri::command(async)]
pub fn set_snapshot_retention(
    app: AppHandle,
    days: Option<u32>,
) -> std::result::Result<(), String> {
    run(&app, |_| {
        let path = retention_path(&app)?;
        if let Some(directory) = path.parent() {
            fs::create_dir_all(directory)?;
        }
        write_file(&path, &serde_json::to_vec_pretty(&Retention { days })?)?;
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    /// Creates a storage in a temporary directory with one saved picture.
    fn create_storage() -> (tempfile::TempDir, Storage, String) {
        let root = tempfile::tempdir().unwrap();
        let storage = Storage::new(root.path());
        let id = storage.create().unwrap();
        storage.save_image(&id, "png", b"image").unwrap();
        storage.save_shapes(&id, json!([1])).unwrap();
        (root, storage, id)
    }

    #[test]
    fn keeps_the_properties_when_the_shapes_change() {
        let (_root, storage, id) = create_storage();
        storage
            .change(&id, |properties| properties.link = Some("link".into()))
            .unwrap();
        let created_at = storage.describe(&id).unwrap().created_at;
        let snapshot = storage.save_shapes(&id, json!([1, 2])).unwrap();
        assert_eq!(snapshot.link.as_deref(), Some("link"));
        assert_eq!(snapshot.created_at, created_at);
        assert_eq!(storage.read_shapes(&id).unwrap(), json!([1, 2]));
        assert_eq!(storage.read_image(&id, "original.png").unwrap(), b"image");
    }

    #[test]
    fn never_changes_a_source_image() {
        let (_root, storage, id) = create_storage();
        for name in ["image-2.jpeg", "image-3.png"] {
            let extension = name.split_once('.').unwrap().1;
            assert_eq!(storage.save_image(&id, extension, b"other").unwrap(), name);
        }
        assert_eq!(storage.read_image(&id, "original.png").unwrap(), b"image");
    }

    #[test]
    fn gives_different_names_to_pictures_of_the_same_second() {
        let (_root, storage, id) = create_storage();
        storage.delete(&id).unwrap();
        let ids = [storage.create().unwrap(), storage.create().unwrap()];
        assert_ne!(ids[0], ids[1]);
        assert!(!ids.contains(&id));
        storage.restore(&id).unwrap();
    }

    #[test]
    fn restores_a_deleted_picture_until_it_is_erased() {
        let (_root, storage, id) = create_storage();
        storage.delete(&id).unwrap();
        assert!(storage.list().unwrap().is_empty());
        assert_eq!(storage.restore(&id).unwrap().id, id);
        storage.delete(&id).unwrap();
        storage.purge().unwrap();
        storage.purge().unwrap();
        assert!(storage.restore(&id).is_err());
    }

    #[test]
    fn erases_only_expired_pictures() {
        let (_root, storage, old) = create_storage();
        let [pinned, open] = [(); 2].map(|()| {
            let id = storage.create().unwrap();
            storage.save_shapes(&id, json!([])).unwrap();
            id
        });
        storage
            .change(&pinned, |properties| properties.is_pinned = true)
            .unwrap();
        storage
            .clean(Local::now() - Duration::days(1), None)
            .unwrap();
        assert_eq!(storage.ids().unwrap().len(), 3);
        storage
            .clean(Local::now() + Duration::days(1), Some(&open))
            .unwrap();
        let ids = storage.ids().unwrap();
        assert!(ids.contains(&pinned) && ids.contains(&open) && !ids.contains(&old));
    }

    #[test]
    fn rejects_a_newer_format() {
        let (_root, storage, id) = create_storage();
        storage
            .change(&id, |properties| properties.version = FORMAT_VERSION + 1)
            .unwrap();
        assert!(storage.read_shapes(&id).is_err());
        assert_eq!(storage.list().unwrap().len(), 1);
    }

    #[test]
    fn rejects_paths_instead_of_names() {
        let (_root, storage, id) = create_storage();
        assert!(storage.read("..").is_err());
        assert!(storage.read("").is_err());
        for name in ["../a.png", "a", ".png", "a/b.png", "a.b.png"] {
            assert!(storage.read_image(&id, name).is_err());
        }
    }

    #[test]
    fn encodes_a_thumbnail() {
        let (_root, storage, id) = create_storage();
        let picture = include_bytes!("../icons/32x32.png");
        let snapshot = storage.save_thumbnail(&id, picture).unwrap();
        let thumbnail = fs::read(snapshot.thumbnail.unwrap().path).unwrap();
        assert!(thumbnail.starts_with(b"RIFF") && thumbnail[8..].starts_with(b"WEBP"));
    }

    #[test]
    fn does_not_replace_a_broken_retention_with_the_default() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join(RETENTION_FILE);
        assert_eq!(read_retention(&path).unwrap(), Some(DEFAULT_RETENTION));
        fs::write(&path, "{").unwrap();
        assert!(read_retention(&path).is_err());
        fs::write(&path, r#"{"days":null}"#).unwrap();
        assert_eq!(read_retention(&path).unwrap(), None);
    }
}
