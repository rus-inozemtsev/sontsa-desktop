/**
 * @see https://github.com/rus-inozemtsev/plotno-updater#before-the-restart
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://bun.sh/docs/bundler/html-static
 */
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { showError } from "@/error";
import { flushSnapshots } from "@/snapshots";
import { finishTextInput } from "@/textInput";

/** Event of the updater before it installs a new version and restarts the app. */
const RESTART_EVENT = "plotno-updater:before-restart";

/** Key of the stored version that was started last. */
const VERSION_KEY = "version";

/** Event that accepts the work to finish before the restart. */
type RestartEvent = CustomEvent<{
  waitUntil: (task: Promise<unknown>) => void;
}>;

/**
 * Brings the app to the front at the first start of a version.
 *
 * - compares the version with the one that was started last
 * - if it is different — stores it and brings the app to the front
 */
async function focusNewVersion() {
  const version = await getVersion();
  if (localStorage.getItem(VERSION_KEY) !== version) {
    localStorage.setItem(VERSION_KEY, version);
    await invoke("activate");
  }
}

/**
 * Prepares the app for the restart.
 *
 * - finishes the text input and saves the changes of the canvas
 * - marks the restart, so that the new process shows the window
 * - returns true if everything is saved
 * - otherwise shows the error and returns false
 */
async function prepareRestart() {
  try {
    finishTextInput();
    await flushSnapshots();
    await invoke("mark_restart");
    return true;
  } catch (error) {
    await showError(error, "Failed to save the picture before the update");
    return false;
  }
}

/** Calls the updater to look for a new version and to show the result. */
export async function checkForUpdates() {
  await invoke("plugin:plotno-updater|check");
}

/**
 * Connects the page to the updater.
 *
 * - saves the changes before the restart
 * - brings a new version to the front at its first start
 */
export function watchUpdates() {
  window.addEventListener(RESTART_EVENT, (event) =>
    (event as RestartEvent).detail.waitUntil(prepareRestart()),
  );
  if (process.env.NODE_ENV === "production") {
    focusNewVersion().catch((error) =>
      console.error("Failed to bring the app to the front:", error),
    );
  }
}
