/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/matchMedia
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/dataset
 * @see https://v2.tauri.app/reference/javascript/api/namespacewindow/#settheme
 * @see https://react.dev/reference/react/useSyncExternalStore
 */
import { useSyncExternalStore } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Color themes of the window. */
export const THEMES = [
  { theme: "dark", label: "Dark" },
  { theme: "light", label: "Light" },
  { theme: "system", label: "System" },
] as const;

/** Color theme of the window. */
export type Theme = (typeof THEMES)[number]["theme"];

/** Theme that is used until the user chooses another one. */
const DEFAULT_THEME: Theme = "dark";

/** Key of the stored theme. */
const THEME_KEY = "theme";

/** Color scheme of the system. */
const darkScheme = matchMedia("(prefers-color-scheme: dark)");

/** Callbacks that run after the theme is changed. */
const listeners = new Set<() => void>();

/** Returns the stored theme, or the default one. */
function getTheme() {
  const stored = localStorage.getItem(THEME_KEY);
  return THEMES.find(({ theme }) => theme === stored)?.theme ?? DEFAULT_THEME;
}

/** Applies the colors of the theme to the document. */
function applyColors() {
  const theme = getTheme();
  const isDark = theme === "system" ? darkScheme.matches : theme === "dark";
  document.documentElement.dataset.theme = isDark ? "app-dark" : "app-light";
}

/**
 * Applies the theme.
 *
 * - applies the colors to the document
 * - applies the theme to the native parts of the window
 */
function applyTheme() {
  applyColors();
  const theme = getTheme();
  getCurrentWindow()
    .setTheme(theme === "system" ? null : theme)
    .catch((error) =>
      console.error("Failed to apply the theme to the window:", error),
    );
}

/**
 * Changes the theme.
 *
 * - stores the theme
 * - applies it and updates the interface
 */
export function setTheme(theme: Theme) {
  localStorage.setItem(THEME_KEY, theme);
  applyTheme();
  for (const listener of listeners) {
    listener();
  }
}

/** Adds a callback and returns the function that removes it. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the theme and updates the component when it changes. */
export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme);
}

/**
 * Describes the state of the window in the data attributes of the document.
 *
 * - `data-theme` — follows the chosen theme and the color scheme of the system
 * - `data-window` — marks a window without the focus
 */
export function watchAppearance() {
  const { dataset } = document.documentElement;

  applyTheme();
  darkScheme.addEventListener("change", applyColors);
  window.addEventListener("blur", () => {
    dataset.window = "inactive";
  });
  window.addEventListener("focus", () => {
    delete dataset.window;
  });
}
