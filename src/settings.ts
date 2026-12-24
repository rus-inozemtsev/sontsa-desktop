/**
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://react.dev/reference/react/useSyncExternalStore
 */
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Settings of the app. The shortcuts are stored by the ids of their actions. */
type Settings = {
  shortcuts: Record<string, string>;
  isLaunchedAtLogin: boolean;
  version: string;
};

/** Settings that were loaded last. */
let settings: Settings = {
  shortcuts: {},
  isLaunchedAtLogin: false,
  version: "",
};

/** Callbacks that run after the settings are loaded. */
const listeners = new Set<() => void>();

/** Loads the settings from the native part of the app and updates the interface. */
export async function loadSettings() {
  settings = await invoke<Settings>("get_settings");
  for (const listener of listeners) {
    listener();
  }
}

/** Replaces the global shortcut of an action. */
export async function setShortcut(id: string, shortcut: string) {
  await invoke("set_shortcut", { id, shortcut });
  await loadSettings();
}

/** Turns the launch of the app at login on or off. */
export async function setLaunchAtLogin(isEnabled: boolean) {
  await invoke("set_launch_at_login", { isEnabled });
  await loadSettings();
}

/** Adds a callback and returns the function that removes it. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the settings and updates the component when they change. */
export function useSettings() {
  return useSyncExternalStore(subscribe, () => settings);
}
