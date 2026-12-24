/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import { IS_MAC, isCommandHeld } from "@/platform";

/** Keyboard shortcut on the current platform and the action that it performs. */
type ShortcutHint = { keys: string; action: string };

/** Selects the label of a shortcut for the current platform. */
const byPlatform = (mac: string, windows: string) => (IS_MAC ? mac : windows);

/** Action with a global shortcut: its id and its name. */
type GlobalAction = { id: string; action: string };

/** Actions that take screenshots. */
export const CAPTURE_ACTIONS: GlobalAction[] = IS_MAC
  ? [
      { id: "area", action: "Capture an area" },
      { id: "window", action: "Capture a window" },
      { id: "screen", action: "Capture the screen" },
    ]
  : [];

/** All actions with global shortcuts. */
export const GLOBAL_ACTIONS: GlobalAction[] = [
  ...CAPTURE_ACTIONS,
  { id: "show", action: "Show the window" },
];

/** Names of the modifier keys on the current platform, in the order of the labels. */
const MODIFIER_LABELS: [string, string][] = [
  ["control", byPlatform("⌃", "Ctrl")],
  ["alt", byPlatform("⌥", "Alt")],
  ["shift", byPlatform("⇧", "Shift")],
  ["super", byPlatform("⌘", "Win")],
];

/**
 * Returns the label of a global shortcut.
 *
 * - names the modifier keys in the order of the platform
 * - removes the prefix from the code of a letter or of a digit
 */
export function getShortcutLabel(shortcut: string) {
  const parts = shortcut.split("+");
  const key = parts.pop()?.replace(/^(Key|Digit)/, "") ?? "";
  const modifiers = MODIFIER_LABELS.filter(([name]) => parts.includes(name));
  return [...modifiers.map(([, label]) => label), key].join(
    byPlatform("", "+"),
  );
}

/** Returns the global shortcuts of the actions. */
export function getGlobalHints(
  shortcuts: Record<string, string>,
  actions: GlobalAction[],
): ShortcutHint[] {
  return actions.flatMap(({ id, action }) => {
    const shortcut = shortcuts[id];
    return shortcut ? [{ keys: getShortcutLabel(shortcut), action }] : [];
  });
}

/** Shortcut that pastes an image. */
export const PASTE_SHORTCUT: ShortcutHint = {
  keys: byPlatform("⌘V", "Ctrl+V"),
  action: "Paste an image",
};

/** Label of the shortcut that moves the focus to the chat. */
export const CHAT_KEYS = byPlatform("⌘J", "Ctrl+J");

/** Label of the shortcut that saves the picture. */
export const SAVE_KEYS = byPlatform("⌃S", "Ctrl+S");

/** Label of the shortcut that makes the panel with the pictures wide or compact. */
export const PICTURES_KEYS = byPlatform("⌘B", "Ctrl+B");

/** Label of the shortcut that opens the settings. */
export const SETTINGS_KEYS = byPlatform("⌘,", "Ctrl+,");

/** Label of the shortcut that opens the list of keys. */
export const HELP_KEYS = byPlatform("⌘/", "Ctrl+/");

/** Label of the shortcut that starts an empty canvas. */
export const NEW_KEYS = byPlatform("⌘N", "Ctrl+N");

/** Groups of the shortcuts inside the window. */
export const SHORTCUT_GROUPS: { title: string; hints: ShortcutHint[] }[] = [
  {
    title: "Picture",
    hints: [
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
    title: "Recent pictures",
    hints: [
      { keys: PICTURES_KEYS, action: "Wide or compact panel" },
      { keys: NEW_KEYS, action: "New canvas" },
      {
        keys: byPlatform("⌘↑ ⌘↓", "Ctrl+↑ Ctrl+↓"),
        action: "Open a newer or older one",
      },
      { keys: "↑ ↓ Enter", action: "Choose in the list" },
      { keys: "A", action: "Add to the canvas from the list" },
      { keys: "P", action: "Pin in the list" },
      { keys: "L", action: "Copy the link in the list" },
      { keys: byPlatform("⌫", "Delete"), action: "Delete in the list" },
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
      {
        keys: byPlatform("⌘U", "Ctrl+U"),
        action: "Install or find an update",
      },
      {
        keys: byPlatform("⌥⌘U", "Ctrl+Alt+U"),
        action: "Hide the update message",
      },
      { keys: SETTINGS_KEYS, action: "Settings" },
      { keys: `? ${HELP_KEYS}`, action: "This list" },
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

/** Tells whether a pressed key opens the settings. */
export function isSettingsShortcut(event: KeyboardEvent) {
  return (
    event.code === "Comma" &&
    isCommandHeld(event) &&
    !event.shiftKey &&
    !event.altKey
  );
}
