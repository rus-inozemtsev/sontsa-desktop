//! @see https://v2.tauri.app/learn/system-tray/
//! @see https://docs.rs/tauri/latest/tauri/menu/struct.MenuItemBuilder.html
//! @see https://docs.rs/tauri/latest/tauri/tray/struct.TrayIconBuilder.html

use tauri::{
    AppHandle, Wry, include_image,
    menu::{MenuBuilder, MenuItem, MenuItemBuilder},
    tray::TrayIconBuilder,
};

use crate::{WINDOW_KEY, focus_main_window, get_shortcut, screenshot::MODES, send_screenshot};

/// Adds the app icon to the system menu bar.
///
/// - creates a menu item with a shortcut label for each way to take a screenshot
/// - adds the items that open the window and quit the app
/// - shows the icon with this menu
pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let mut menu = MenuBuilder::new(app);
    for mode in &MODES {
        let item = MenuItemBuilder::new(mode.label)
            .accelerator(get_shortcut(mode.key).to_string())
            .handler(|item: &MenuItem<Wry>, _event| {
                send_screenshot(item.app_handle(), mode.capture)
            })
            .build(app)?;
        menu = menu.item(&item);
    }
    let open = MenuItemBuilder::new("Open Sontsa")
        .accelerator(get_shortcut(WINDOW_KEY).to_string())
        .handler(|item: &MenuItem<Wry>, _event| focus_main_window(item.app_handle()))
        .build(app)?;
    let menu = menu.separator().item(&open).quit_with_text("Quit Sontsa");
    TrayIconBuilder::new()
        .icon_templated(include_image!("icons/tray.png"))
        .tooltip("Sontsa")
        .menu(&menu.build()?)
        .build(app)?;
    Ok(())
}
