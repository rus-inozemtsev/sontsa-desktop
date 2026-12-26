//! @see https://github.com/rus-inozemtsev/plotno-desktop
//! @see https://v2.tauri.app/learn/system-tray/
//! @see https://docs.rs/tauri/latest/tauri/menu/struct.MenuItemBuilder.html
//! @see https://docs.rs/tauri/latest/tauri/tray/struct.TrayIconBuilder.html

use plotno_desktop::shortcuts;
use tauri::{
    AppHandle, Wry, include_image,
    menu::{Menu, MenuBuilder, MenuItem, MenuItemBuilder},
    tray::TrayIconBuilder,
};

use crate::{
    focus_main_window, screenshot,
    settings::{self, SHOW_ACTION},
};

/// Id of the icon in the menu bar.
const TRAY_ID: &str = "main";

/// Creates a menu item.
///
/// - shows the shortcut of the action, if there is one
/// - runs the handler on a click
fn build_item(
    app: &AppHandle,
    label: &str,
    action: Option<&str>,
    handler: impl Fn(&AppHandle) + Send + Sync + 'static,
) -> tauri::Result<MenuItem<Wry>> {
    let mut item = MenuItemBuilder::new(label);
    if let Some(accelerator) = action.and_then(|action| shortcuts::accelerator(app, action)) {
        item = item.accelerator(accelerator);
    }
    item.handler(move |item: &MenuItem<Wry>, _event| handler(item.app_handle()))
        .build(app)
}

/// Builds the menu of the app icon.
///
/// - creates an item for each way to take a screenshot
/// - adds the items that open the window and the settings, check for updates and quit the app
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let mut menu = MenuBuilder::new(app);
    for mode in screenshot::modes() {
        menu = menu.item(&build_item(app, mode.label, Some(mode.id), mode.run)?);
    }
    menu.separator()
        .item(&build_item(
            app,
            "Open Sontsa",
            Some(SHOW_ACTION),
            focus_main_window,
        )?)
        .item(&build_item(app, "Settings…", None, settings::open)?)
        .item(&build_item(
            app,
            "Check for Updates…",
            None,
            plotno_updater::check,
        )?)
        .quit_with_text("Quit Sontsa")
        .build()
}

/// Adds the app icon with its menu to the system menu bar.
pub fn create(app: &AppHandle) -> tauri::Result<()> {
    TrayIconBuilder::with_id(TRAY_ID)
        .icon_templated(include_image!("icons/tray.png"))
        .tooltip("Sontsa")
        .menu(&build_menu(app)?)
        .build(app)?;
    Ok(())
}

/// Builds the menu again, so that it shows the current shortcuts.
pub fn refresh(app: &AppHandle) {
    let result = build_menu(app).and_then(|menu| match app.tray_by_id(TRAY_ID) {
        Some(tray) => tray.set_menu(Some(menu)),
        None => Ok(()),
    });
    if let Err(error) = result {
        eprintln!("Failed to update the menu bar: {error}");
    }
}
