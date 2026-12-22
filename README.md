# Sontsa

This template should help get you started developing with Tauri, React and Typescript in Vite.

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## Code Checks

The linter, the formatter and the type checker are built into [Bun](https://bun.sh/blog/bun-v1.5), so there is nothing else to install. They need Bun 1.5 or later: run `bun upgrade` to update it.

| Command           | Action                                                      |
| ----------------- | ----------------------------------------------------------- |
| `bun lint`        | Finds problems in the code                                  |
| `bun lint --fix`  | Finds problems and applies the safe fixes                   |
| `bun fmt`         | Formats all files                                           |
| `bun fmt --check` | Lists files that are not formatted and does not change them |
| `bun check`       | Checks the types                                            |

Run all checks before a commit:

```bash
bun lint && bun fmt --check && bun check
```

The rules and the ignored files are set in `bunfig.toml`.

## Keyboard Shortcuts

`Ctrl+Option+Cmd` is the base for all global shortcuts in this app. Every new shortcut is this base plus one key.

| Shortcut                | Action                                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `Ctrl+Option+Cmd+Space` | Brings the app window to the front                                                                                                          |
| `Ctrl+Option+Cmd+0`     | Takes a screenshot of the screen with the mouse pointer and adds it to the editor as a new layer on top (macOS only)                        |
| `Ctrl+Option+Cmd+9`     | Lets you click a window, takes a screenshot of it and adds it to the editor as a new layer on top; `Esc` cancels (macOS only)               |
| `Ctrl+Option+Cmd+8`     | Lets you select an area of the screen, takes a screenshot of it and adds it to the editor as a new layer on top; `Esc` cancels (macOS only) |

Shortcuts inside the app window. Tools and colors are numbered from left to right in the toolbar.

| macOS             | Windows         | Action                          |
| ----------------- | --------------- | ------------------------------- |
| `Ctrl+<number>`   | `Ctrl+<number>` | Activates a tool                |
| `Option+<number>` | `Alt+<number>`  | Activates a color               |
| `Ctrl+S`          | `Ctrl+S`        | Saves the picture as a PNG file |
