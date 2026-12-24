//! @see https://v2.tauri.app/learn/window-menu/
//! @see https://v2.tauri.app/plugin/opener/

use tauri::{
    AppHandle, Wry,
    menu::{HELP_SUBMENU_ID, Menu, MenuItem, MenuItemBuilder},
};
use tauri_plugin_opener::OpenerExt;

/// Address of the documentation.
const DOCS_URL: &str = "https://plotno.by/docs/sontsa";

/// Opens the documentation in the browser.
fn open_docs(app: &AppHandle) {
    if let Err(error) = app.opener().open_url(DOCS_URL, None::<&str>) {
        eprintln!("Failed to open the documentation: {error}");
    }
}

/// Builds the menu of the app.
///
/// - creates the default menu
/// - adds an item that opens the documentation to the Help menu
pub fn build_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    let docs = MenuItemBuilder::new("Docs")
        .handler(|item: &MenuItem<Wry>, _event| open_docs(item.app_handle()))
        .build(app)?;
    if let Some(help) = menu.get(HELP_SUBMENU_ID)
        && let Some(help) = help.as_submenu()
    {
        help.append(&docs)?;
    }
    Ok(menu)
}
