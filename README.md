# Sontsa

A desktop app that takes screenshots, marks them up and shares them. It is built with [Tauri](https://v2.tauri.app). This repository holds the native part. The interface is in the folder `web/editor` of the [site repository](https://github.com/rus-inozemtsev/sontsa), which also shows it in the browser at <https://sontsa.plotno.by/app>.

## Development

Clone both repositories into one folder: this one takes the interface from `../sontsa/web`.

```bash
bun install
bun install --cwd ../sontsa/web
bun run tauri dev
```

[Next.js](https://nextjs.org/docs/app/guides/static-exports) builds the interface: `scripts/dev.ts` starts its development server on the port from `src-tauri/tauri.conf.json`, and `scripts/build.ts` copies its static export to `dist` for the release.

## Code Checks

The linter, the formatter and the type checker are built into [Bun](https://bun.sh/blog/bun-v1.5), so there is nothing else to install. They need Bun 1.5 or later: run `bun upgrade` to update it.

| Command           | Action                                                      |
| ----------------- | ----------------------------------------------------------- |
| `bun lint`        | Finds problems in the code                                  |
| `bun lint --fix`  | Finds problems and applies the safe fixes                   |
| `bun fmt`         | Formats all files                                           |
| `bun fmt --check` | Lists files that are not formatted and does not change them |
| `bun check`       | Checks the types                                            |
| `cargo fmt`       | Formats the native part, run it in `src-tauri`              |
| `cargo test`      | Runs the tests of the native part, run it in `src-tauri`    |

[Husky](https://typicode.github.io/husky/) runs the checks except for the tests before each commit and stops the commit if one of them fails. `bun install` turns the hook on, and the checks themselves are in `.husky/pre-commit`.

The rules are set in `bunfig.toml`. The interface has its own checks in its repository.

## Release

The release needs the [GitHub CLI](https://cli.github.com/). Set it up once with an account that can write to the repository:

```bash
brew install gh
gh auth login
```

The release also needs the signing files in the folder `~/.tauri`. They are not in the repository. Keep a backup copy of the folder: without the update key, installed apps cannot receive new versions.

| File                      | Purpose                                                      |
| ------------------------- | ------------------------------------------------------------ |
| `sontsa-desktop.env`      | The settings of the release: names and paths of the keys     |
| `sontsa-desktop.key`      | The private key that signs updates                           |
| `sontsa-developer-id.key` | The private key of the Developer ID certificate              |
| `sontsa-developer-id.cer` | The Developer ID certificate                                 |
| `AuthKey_<key id>.p8`     | The App Store Connect key that sends the app to notarization |

`sontsa-desktop.env` sets these [variables](https://v2.tauri.app/distribute/sign/macos/):

- `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
- `APPLE_SIGNING_IDENTITY`
- `APPLE_API_ISSUER`, `APPLE_API_KEY` and `APPLE_API_KEY_PATH`

On a new Mac, add the certificate and its key to the login keychain:

```bash
security import ~/.tauri/sontsa-developer-id.key -T /usr/bin/codesign
security import ~/.tauri/sontsa-developer-id.cer
```

If `security find-identity -v -p codesigning` does not show the certificate, install the **Developer ID - G2** certificate from the [Apple PKI page](https://www.apple.com/certificateauthority/).

Run the command on a Mac, on the `main` branch, with all changes committed:

```bash
bun run release patch
```

Use `minor`, `major` or an exact version instead of `patch` when needed. The command:

- checks that the GitHub CLI is signed in, that the release settings and the folders of the extension and of the site exist, and that all changes of the interface are committed
- increases the version in `package.json`, which is the version of the app
- builds the extension for Safari from `../sontsa-extension`
- builds the interface from `../sontsa/web`
- builds the app for macOS, signs it and sends the app and the installer to Apple for notarization
- commits the new version and creates a `v<version>` tag
- pushes the commit and the tag to GitHub
- publishes a GitHub release with the files from `src-tauri/target/release/upload/`

| File                                  | Purpose                                                   |
| ------------------------------------- | --------------------------------------------------------- |
| `sontsa_<version>_aarch64.dmg`        | The installer that users download                         |
| `sontsa_<version>_aarch64.app.tar.gz` | The archive that installed apps download to update        |
| `latest.json`                         | The version, the address and the signature of the archive |

The app is signed with a Developer ID certificate and notarized by Apple, so macOS opens it after a download without **Open Anyway**. Only the release is signed this way: other builds have an ad-hoc signature.

If the build fails, no commit or tag is created. Run `git restore package.json` before the next attempt.

## Updates

The app checks the latest GitHub release at the start, at a regular interval, after the computer wakes up and when the window gets the focus. A message in the lower right corner shows the current and the new version. **Update** downloads and installs the new version and restarts the app, **Hide** hides the message until a later check or the next start. Before the restart the app saves the open picture; if that fails, it does not restart. At its first start, a new version comes to the front. The regular check is off in development mode. **Check for Updates…** in the macOS menu bar and **Check for updates** in the settings check at once.

The updates come from the shared library [plotno-updater](https://github.com/rus-inozemtsev/plotno-updater). To take its new version, change the tag in `src-tauri/Cargo.toml`.

## Window

- A header with the name of the app replaces the system title bar on macOS: drag it or an empty part of the toolbar to move the window, double-click it to zoom the window. On Windows the system title bar stays
- Closing the window on macOS hides it. Click the icon in the Dock, press `Ctrl+Option+Cmd+Space` or choose **Open Sontsa** in the menu bar to show it again
- The app remembers the size and the position of the window
- The panel at the left edge holds the recent pictures and the menu of the profile. The first button of the toolbar makes it compact: small pictures and the avatar stay

The colors and sizes come from `web/app/plotno.css` of the site repository, which is shared by all plotno products. Do not change this copy.

## Settings

Press `Cmd+,` on macOS or `Ctrl+,` on Windows, use the menu of the profile at the bottom of the left panel, or choose **Settings…** in the macOS menu bar:

- the global shortcuts: a new one needs at least two modifier keys and a letter, a digit or the space bar
- the time during which the pictures are kept: 7, 30 or 90 days, or without a limit
- the start of the app at login: on macOS the window stays hidden until you open it
- the color theme: dark, light or the theme of the system. The app starts with the dark one
- the version of the app and the check for updates

The documentation on [plotno.by](https://plotno.by/docs/sontsa) opens from the menu of the profile and, on macOS, from the **Help** menu.

The changed shortcuts are kept in `shortcuts.json` in the configuration folder of the app.

## Account

**Sign in** in the menu of the profile opens the sign-in page of `auth.plotno.by` in the browser. The account is optional: the avatar stays empty without it, and all functions work.

- The app keeps the name, the email and the avatar in `account.json` in its configuration folder, and the refresh token in the macOS keychain or in the Windows Credential Manager
- **Sign out** deletes both and revokes the token
- **Account** opens the page `auth.plotno.by`, where the user changes the profile. The app itself does not change it
- The app requests the profile again at the start and when its window gets the focus, with a pause between the requests. After **Account** it does so without the pause
- The app is the client `sontsa-desktop` of the auth service. To use another service, set `SONTSA_AUTH_URL` during the build

## Browser Extension

The [extension for Chrome and Safari](https://github.com/rus-inozemtsev/sontsa-extension) captures a whole web page and opens it in the app as a new picture, which also appears in the list of the recent pictures (macOS only).

- At its start the app writes its description for Google Chrome, `dev.sontsa.desktop.json` in the folder `NativeMessagingHosts`. Chrome then starts the executable of the app, which receives the picture and opens it in the running app. The code is in `src-tauri/src/native_host.rs`
- Chrome lets only the extension with the identifier from `native_host.rs` do this
- The extension for Safari is inside the app. Turn it on in Safari, **Settings → Extensions**
- The app deletes the file of the picture after it reads it

The release takes the extension for Safari from the folder `sontsa-extension` next to this one.

## Recent Pictures

The panel to the left of the canvas lists the saved pictures by day, from the newest to the oldest. Choose one to go on with its marks: they stay separate objects.

- A new capture opens as a new picture. A pasted or dropped image becomes a new layer of the open picture, or a new picture if the canvas is empty. To join two captures, drag one from the panel to the canvas, or press `A` in the list: it becomes a new layer with its marks, and the saved picture does not change. Undo removes the layer
- The app saves each change by itself and shows the same picture after a restart or an update. An empty canvas is not saved, so the picture keeps its last state
- Pictures stay on this computer until you press **Share**. A shared picture has a link button that copies the address again
- Pictures are erased 30 days after the last change. The settings change this period. Pinned pictures and the open one are kept
- A deleted picture can be restored for a few seconds with **Undo** or the undo shortcut in the panel, then it is erased
- In a window narrower than 1024 px the panel is compact and opens over the canvas

Each picture has its own folder in `snapshots` in the local data folder of the app (`~/Library/Application Support/dev.sontsa.desktop` on macOS), named after the local date and time:

| File                         | Content                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| `original.png`               | The first image. The app never changes it. Another image type has its own extension                    |
| `image-2.png`, `image-3.png` | The images that were added later                                                                       |
| `marks.json`                 | The version of the format, the dates, the link, the pin and all objects with their positions and crops |
| `thumb.webp`                 | The thumbnail. The app renders it again after a change and when it restores the picture at the start   |

There is no database: the list is built from the folders. The code is in `src-tauri/src/snapshots.rs`, and in `web/editor/snapshots.ts` of the site repository. The retention period is in `snapshots.json` in the configuration folder of the app.

## Installation on macOS

The app helps to finish the installation. The installation, the sign-in and the global shortcuts come from [plotno-desktop](https://github.com/rus-inozemtsev/plotno-desktop), which all apps share. To take its new version, change the tag in `src-tauri/Cargo.toml`.

- If it is opened from the disk image, it offers to move itself to **Applications**
- If it is opened from **Applications** and its disk image is still attached, it offers to eject the image and to move the file to the Trash. After a refusal it does not ask again

## Images and Texts

- Paste an image or drop image files on the window to add them as new layers of the open picture
- Double-click a text with the selection tool to edit it
- Double-click an arrow with the selection or the arrow tool to write a label on it. The label moves with the arrow, and an empty text removes it
- Press the crop button to crop the selected image, or the top one if no image is selected: draw a frame, drag it from the inside to move it or drag its corners to resize it, then press `Enter` to apply or `Esc` to cancel
- Press the crop button again and then **Reset** to restore the whole image

## Screen Recording Permission

macOS allows screenshots only after you give Sontsa the screen recording permission. If there is no permission, Sontsa shows a window instead of taking a screenshot:

- **Continue** deletes the old decision about Sontsa and opens the system permission window. The old decision stops working if it was made for a version with another signature
- After the request, the same window offers to restart Sontsa, because macOS applies the permission at the next start

## Zoom and Move

New shapes and texts have the same size on the screen at any zoom. A saved, copied or shared picture keeps the full resolution of its images.

| macOS                      | Windows                           | Action                                 |
| -------------------------- | --------------------------------- | -------------------------------------- |
| Pinch or `Cmd` + scroll    | Pinch or `Ctrl` + wheel           | Zooms at the mouse pointer             |
| Scroll or `Space` + drag   | Wheel or `Space` + drag           | Moves the canvas                       |
| `Cmd++`, `Cmd+-`           | `Ctrl++`, `Ctrl+-`                | Zooms at the center                    |
| Arrow keys                 | Arrow keys                        | Move the canvas if nothing is selected |
| `Cmd+0`                    | `Ctrl+0`                          | Shows the whole picture                |
| `Cmd+1` or the zoom button | `Ctrl+Shift+1` or the zoom button | Shows the actual size                  |

## Work Offline

Sontsa works without an account. Captures, the canvas, the recent pictures, copying and saving work without the internet. Only these things need it:

- a link to the picture, also for Telegram and WhatsApp: without a connection a message says so
- the chat, which also needs a Claude account: it says that there is no connection and keeps trying
- updates: the app checks for them again later
- the sign-in

## Copy and Share

- **Copy** copies the picture to the clipboard
- **Share** uploads the picture to the API and copies the link to its page on the site, `https://sontsa.plotno.by/view/<id>`
- If Telegram, WhatsApp or Claude is installed, hover over **Share** or focus it and press the down arrow key to open a menu with these apps. The apps are found when Sontsa starts
  - **Telegram** and **WhatsApp** open with the link in a new message
  - **Claude** receives the picture through the clipboard: a dialog explains how to paste it into a chat and opens the app. The picture is not uploaded

## Chat

If [Claude Code](https://code.claude.com/docs/en/setup) is installed, a chat with Claude appears to the right of the canvas. The last button of the toolbar shows and hides it. In a narrow window the chat is hidden at first and covers the canvas when you open it. The app looks for the `claude` command when it starts. If only the Claude desktop app is installed, a line at the bottom of the canvas links to the installation page of Claude Code; it can be closed permanently. Without both, there is no chat.

- Claude sees the canvas: a picture of it is sent together with your message if the canvas is not empty and has changed since the last sent picture. The chat does not show this picture
- Claude can change the texts that you added to the canvas and the labels of the arrows, for example to correct typos. The position, the color and the size of a text stay the same. Claude can also move the objects of the canvas, for example place the arrows closer to the buttons on a screenshot. The color and the outline width stay the same. To undo the last changes, use the undo shortcut or ask Claude to put everything back as it was. Text inside a screenshot is a part of the picture and cannot be changed
- `Enter` sends the message, `Shift+Enter` starts a new line
- The button at the top of the panel starts a new chat. Chats are not saved
- If you are not signed in, **Sign in** opens the sign-in page of Claude Code in the browser. Sontsa does not read or store the account data

The app runs the installed `claude` command with two tools that change a text and move an object on the canvas, so the chat cannot read files or run commands. The tools work inside the connection between the app and the command and do not open a network port. It also ignores your `CLAUDE.md` files, hooks, plugins and MCP servers.

## Save

The save button suggests a file name with the local date and time: `sontsa-screenshot-<date>-<time>.png`.

## Menu Bar

The Sontsa icon in the macOS menu bar opens a menu that takes a screenshot of the screen, of an area or a window, or of a window that you scroll, and shows the shortcut of each action. The same menu shows the window, checks for updates and quits the app (macOS only).

## Keyboard Shortcuts

Global shortcuts work in any app and can be changed in the settings.

| Shortcut                | Action                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `Shift+Cmd+8`           | Takes a screenshot of the screen with the mouse pointer (macOS only)                               |
| `Shift+Cmd+9`           | Lets you select an area; `Space` switches between an area and a window, `Esc` cancels (macOS only) |
| `Shift+Cmd+0`           | Lets you select a window and scroll it, and joins it into one long picture (macOS 12.3 or newer)   |
| `Ctrl+Option+Cmd+Space` | Brings the app window to the front                                                                 |

A capture with scrolling works in these steps:

1. Press `Shift+Cmd+0` and click a window. `Esc` cancels the selection
2. Scroll the window with the mouse or the trackpad. A strip near the window shows the buttons **Cancel** and **Done**
3. Press **Done** or the same shortcut again

Only the part that was scrolled gets into the picture, without the panels on its sides. If the window was not scrolled, the picture shows the whole window. If you scroll too fast, the strip asks you to scroll back: the app needs a common part of two pictures to join them. The capture ends by itself when the window is closed or resized, or when the picture reaches the largest size that the editor can export; the captured part is kept.

The pictures come from ScreenCaptureKit, and the module `src-tauri/src/stitch` joins them on this computer.

After a screenshot a small window asks what to do with it. The app that you work in stays active:

| Shortcut | Action                                                      |
| -------- | ----------------------------------------------------------- |
| `Enter`  | Opens the screenshot in the editor as a new picture         |
| `Cmd+C`  | Copies the screenshot to the clipboard and does not keep it |
| `Esc`    | Discards the screenshot                                     |

The screenshot can also be dragged out of this window with the mouse, for example to a chat, a folder or a web page. The other app receives the file `sontsa-screenshot-<date>-<time>.png`, the window closes and the screenshot is not kept. If no app accepts the file, the window returns with the screenshot. The accepted file stays in the temporary folder of the user and is deleted at a later start of the app or a later screenshot, after 24 hours have passed.

Press `?` or the keyboard button at the bottom of the canvas to see the list of shortcuts in the app.

Shortcuts inside the app window. Tools and colors are numbered from left to right in the toolbar.

| macOS             | Windows                    | Action                                                                   |
| ----------------- | -------------------------- | ------------------------------------------------------------------------ |
| `Ctrl+<number>`   | `Ctrl+<number>`            | Activates a tool                                                         |
| `Option+<number>` | `Alt+<number>`             | Activates a color                                                        |
| `Ctrl+8`          | `Ctrl+8`                   | Crops an image                                                           |
| `Ctrl+S`          | `Ctrl+S`                   | Saves the picture as a PNG file                                          |
| Double `Esc`      | Double `Esc`               | Activates the selection tool                                             |
| `Cmd+A`           | `Ctrl+A`                   | Selects the whole canvas                                                 |
| `Cmd+C`           | `Ctrl+C`                   | Copies the selected canvas as a picture                                  |
| `Shift+Cmd+L`     | `Ctrl+Shift+L`             | Shares the picture and copies the link                                   |
| `Cmd+B`           | `Ctrl+B`                   | Makes the left panel wide or compact                                     |
| `Cmd+N`           | `Ctrl+N`                   | Starts an empty canvas                                                   |
| `Cmd+↑`, `Cmd+↓`  | `Ctrl+↑`, `Ctrl+↓`         | Opens a newer or an older picture                                        |
| `Cmd+J`           | `Ctrl+J`                   | Opens the chat and moves the focus to it; `Esc` returns it to the canvas |
| `Cmd+Option+B`    | `Ctrl+Alt+B`               | Shows or hides the chat                                                  |
| `Cmd+Z`           | `Ctrl+Z`                   | Undoes the last change of the canvas                                     |
| `Shift+Cmd+Z`     | `Ctrl+Shift+Z` or `Ctrl+Y` | Redoes the undone change                                                 |
| `Cmd+]`           | `Ctrl+]`                   | Moves the selected shape one layer up                                    |
| `Cmd+[`           | `Ctrl+[`                   | Moves the selected shape one layer down                                  |
| `Option+Cmd+]`    | `Ctrl+Alt+]`               | Moves the selected shape to the top                                      |
| `Option+Cmd+[`    | `Ctrl+Alt+[`               | Moves the selected shape to the bottom                                   |
| `?` or `Cmd+/`    | `?` or `Ctrl+/`            | Opens or closes the list of shortcuts                                    |
| `Cmd+U`           | `Ctrl+U`                   | Installs the update or checks for it                                     |
| `Option+Cmd+U`    | `Ctrl+Alt+U`               | Hides the message about the update                                       |
| `Cmd+,`           | `Ctrl+,`                   | Opens or closes the settings                                             |

Objects of the canvas, on both systems. The arrow keys use `Option` on macOS and `Alt` on Windows.

| Shortcut                | Action                                                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Tab`, `Shift+Tab`      | Selects the next or the previous object. After the last one the focus goes to the buttons and the chat                                                |
| Arrow keys              | Move the selected object or the crop frame. If nothing is selected, they move the canvas                                                              |
| `Option` + arrow keys   | Resize the selected object or the crop frame, or move the tip of an arrow                                                                             |
| `Shift` with arrow keys | Makes the step larger                                                                                                                                 |
| `Enter`                 | Adds a shape or a text in the center of the canvas with the active tool, edits the selected text or the label of the selected arrow, applies the crop |
| `Delete`                | Deletes the selected object                                                                                                                           |

In the list of the recent pictures, on both systems:

| Shortcut                | Action                                                        |
| ----------------------- | ------------------------------------------------------------- |
| `↑`, `↓`, `Home`, `End` | Move the focus                                                |
| `Enter`                 | Opens the picture                                             |
| `A`                     | Adds it to the canvas as a new layer                          |
| `P`                     | Pins or unpins it                                             |
| `L`                     | Copies the link to a shared picture                           |
| `Delete`                | Deletes it; `Cmd+Z` or `Ctrl+Z` restores it for a few seconds |
| `Esc`                   | Returns the focus to the canvas                               |

`Tab` also reaches all buttons, and `Enter` presses the focused one. Press the down arrow key on **Share** to open its menu. Only the pen needs a pointer.

Undo covers all changes of the canvas, also the changes that the chat made: all changes of one answer are undone together. While you type, the same shortcut undoes the text input. It works for the canvas again when the input of the chat is empty. In the chat and in a text field, the shortcuts that select and copy the canvas work with the text. Each picture has its own undo history, which ends when you open another picture or quit the app.

## License

[PolyForm Strict License 1.0.0](LICENSE) with [additional permissions](ADDITIONAL-PERMISSIONS.md).
