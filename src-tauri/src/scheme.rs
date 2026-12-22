//! @see https://developer.apple.com/documentation/appkit/nsworkspace/urlforapplication(toopen:)-7qkzf
//! @see https://developer.apple.com/documentation/appkit/nsworkspace/open(_:)
//! @see https://learn.microsoft.com/en-us/previous-versions/windows/internet-explorer/ie-developer/platform-apis/aa767914(v=vs.85)
//! @see https://docs.rs/windows-registry/latest/windows_registry/
//! @see https://v2.tauri.app/plugin/opener/

#[cfg(target_os = "macos")]
use objc2::rc::Retained;
#[cfg(target_os = "macos")]
use objc2_app_kit::NSWorkspace;
#[cfg(target_os = "macos")]
use objc2_foundation::{NSString, NSURL};

/// Returns the address of the app that opens the links with the given scheme.
///
/// - builds a link with the scheme
/// - asks the system for the default app that opens the link
#[cfg(target_os = "macos")]
fn find_app(scheme: &str) -> Option<Retained<NSURL>> {
    let link = NSURL::URLWithString(&NSString::from_str(&format!("{scheme}://")))?;
    NSWorkspace::sharedWorkspace().URLForApplicationToOpenURL(&link)
}

/// Tells whether an installed app opens the links with the given scheme.
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn is_scheme_supported(scheme: &str) -> bool {
    find_app(scheme).is_some()
}

/// Tells whether an installed app opens the links with the given scheme.
///
/// - opens the registry key of the scheme
/// - checks that the key describes a link scheme
#[cfg(windows)]
#[tauri::command]
pub fn is_scheme_supported(scheme: &str) -> bool {
    windows_registry::CLASSES_ROOT
        .open(scheme)
        .and_then(|key| key.get_string("URL Protocol"))
        .is_ok()
}

/// Brings the app that opens the links with the given scheme to the front.
///
/// - finds the app
/// - starts it or activates it if it is running
/// - returns a text of the error if it fails
#[cfg(target_os = "macos")]
#[tauri::command]
pub fn open_app(scheme: &str) -> Result<(), String> {
    let is_opened =
        find_app(scheme).is_some_and(|app| NSWorkspace::sharedWorkspace().openURL(&app));
    if is_opened {
        Ok(())
    } else {
        Err("the app cannot be opened".into())
    }
}

/// Brings the app that opens the links with the given scheme to the front.
///
/// - opens a link that contains only the scheme
/// - returns a text of the error if it fails
#[cfg(windows)]
#[tauri::command]
pub fn open_app(app: tauri::AppHandle, scheme: &str) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;

    app.opener()
        .open_url(format!("{scheme}://"), None::<&str>)
        .map_err(|error| error.to_string())
}
