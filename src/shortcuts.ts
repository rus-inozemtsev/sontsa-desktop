/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import { IS_MAC, isCommandHeld } from "@/platform";

/** Keyboard shortcut on the current platform and the action that it performs. */
type ShortcutHint = { keys: string; action: string };

/** Selects the label of a shortcut for the current platform. */
const byPlatform = (mac: string, windows: string) => (IS_MAC ? mac : windows);

/** Global shortcuts that take screenshots. */
export const CAPTURE_SHORTCUTS: ShortcutHint[] = IS_MAC
  ? [
      { keys: "⌃⌥⌘8", action: "Capture an area" },
      { keys: "⌃⌥⌘9", action: "Capture a window" },
      { keys: "⌃⌥⌘0", action: "Capture the screen" },
    ]
  : [];

/** Shortcut that pastes an image. */
export const PASTE_SHORTCUT: ShortcutHint = {
  keys: byPlatform("⌘V", "Ctrl+V"),
  action: "Paste an image",
};

/** Label of the shortcut that installs an update. */
export const UPDATE_KEYS = byPlatform("⌘U", "Ctrl+U");

/** Label of the shortcut that moves the focus to the chat. */
export const CHAT_KEYS = byPlatform("⌘J", "Ctrl+J");

/** Label of the shortcut that saves the picture. */
export const SAVE_KEYS = byPlatform("⌃S", "Ctrl+S");

/** Groups of shortcuts in the list of keys. */
export const SHORTCUT_GROUPS: { title: string; hints: ShortcutHint[] }[] = [
  {
    title: "Picture",
    hints: [
      ...CAPTURE_SHORTCUTS,
      {
        keys: byPlatform("⌃⌥⌘Space", "Ctrl+Alt+Win+Space"),
        action: "Show the window",
      },
      PASTE_SHORTCUT,
      { keys: SAVE_KEYS, action: "Save as PNG" },
      {
        keys: byPlatform("⌘A ⌘C", "Ctrl+A Ctrl+C"),
        action: "Copy the picture",
      },
      { keys: byPlatform("⇧⌘L", "Ctrl+Shift+L"), action: "Copy a link" },
    ],
  },
  {
    title: "Tools",
    hints: [
      { keys: byPlatform("⌃1–7", "Ctrl+1–7"), action: "Choose a tool" },
      { keys: byPlatform("⌃8", "Ctrl+8"), action: "Crop an image" },
      { keys: byPlatform("⌥1–8", "Alt+1–8"), action: "Choose a color" },
      { keys: "Enter", action: "Add a shape or edit a text" },
      { keys: "Esc Esc", action: "Back to selection" },
    ],
  },
  {
    title: "Objects",
    hints: [
      { keys: "Tab", action: "Next object" },
      { keys: "↑ ↓ ← →", action: "Move" },
      { keys: byPlatform("⌥ + arrows", "Alt + arrows"), action: "Resize" },
      { keys: "Shift", action: "Larger step with the arrows" },
      {
        keys: byPlatform("⌘] ⌘[", "Ctrl+] Ctrl+["),
        action: "One layer up or down",
      },
      { keys: byPlatform("⌫", "Delete"), action: "Delete" },
      { keys: byPlatform("⌘Z", "Ctrl+Z"), action: "Undo" },
      { keys: byPlatform("⇧⌘Z", "Ctrl+Shift+Z"), action: "Redo" },
    ],
  },
  {
    title: "Window",
    hints: [
      {
        keys: byPlatform("⌘0", "Ctrl+0"),
        action: "Show the whole picture",
      },
      { keys: byPlatform("⌘1", "Ctrl+Shift+1"), action: "Actual size" },
      { keys: byPlatform("⌘+ ⌘−", "Ctrl++ Ctrl+−"), action: "Zoom" },
      { keys: CHAT_KEYS, action: "Go to the chat" },
      { keys: UPDATE_KEYS, action: "Install the update" },
      { keys: byPlatform("? ⌘/", "? Ctrl+/"), action: "This list" },
    ],
  },
];

/**
 * Tells whether a pressed key opens the list of keys.
 *
 * - Command or Control with the slash key — opens it everywhere
 * - question mark — opens it outside text fields
 */
export function isHelpShortcut(event: KeyboardEvent) {
  if (event.code === "Slash" && isCommandHeld(event) && !event.altKey) {
    return true;
  }
  return (
    event.key === "?" &&
    !event.metaKey &&
    !event.ctrlKey &&
    !(event.target instanceof HTMLTextAreaElement)
  );
}
