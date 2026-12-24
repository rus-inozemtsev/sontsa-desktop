/**
 * @see https://v2.tauri.app/plugin/updater/
 * @see https://v2.tauri.app/plugin/dialog/
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://v2.tauri.app/develop/calling-frontend/
 * @see https://react.dev/reference/react/useEffect
 * @see https://bun.sh/docs/bundler/html-static
 */
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { message } from "@tauri-apps/plugin-dialog";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";
import { isCommandHeld } from "@/platform";
import { UPDATE_KEYS } from "@/shortcuts";
import { flushSnapshots } from "@/snapshots";
import { finishTextInput } from "@/textInput";

/** Shortest time between two successful checks for a new version, in milliseconds. */
const CHECK_INTERVAL = 60 * 60 * 1000;

/** Time between two comparisons of the clock with the last check, in milliseconds. */
const TICK_INTERVAL = 5 * 60 * 1000;

/** Time during which a postponed message stays hidden, in milliseconds. */
const POSTPONE_INTERVAL = 24 * 60 * 60 * 1000;

/** Event that asks for a check for a new version. */
export const UPDATE_CHECK_EVENT = "update-check-requested";

/** Key of the stored version that was started last. */
const VERSION_KEY = "version";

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
 * Downloads a new version if there is one.
 *
 * - checks the latest release
 * - if this version is already downloaded — returns the downloaded update
 * - downloads the update and verifies its signature
 * - returns the update, or nothing if the app is up to date
 */
async function downloadUpdate(downloaded: Update | null) {
  const update = await check();
  if (downloaded && update?.version === downloaded.version) {
    return downloaded;
  }
  await update?.download();
  return update;
}

/**
 * Renders a message about a downloaded new version.
 *
 * - at the first start of a new version — brings the app to the front
 * - checks for a new version at the start, at a regular interval, after the sleep of the computer and when the window gets the focus
 * - downloads it in the background and shows the message
 * - on a request from the menu bar or from the settings — checks at once and tells if there is no new version
 * - on "Restart" or Command or Control with U — saves the changes of the canvas, installs the new version and restarts the app
 * - on "Later" — hides the message for a while or until a newer version
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [isHidden, setIsHidden] = useState(false);
  const checkRef = useRef<Promise<Update | null> | null>(null);
  const [isInstalling, setIsInstalling] = useState(false);
  const checkedAtRef = useRef(-Infinity);
  const postponedAtRef = useRef(-Infinity);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") {
      focusNewVersion().catch((error) =>
        console.error("Failed to bring the app to the front:", error),
      );
    }
  }, []);

  /**
   * Looks for a new version.
   *
   * - joins the check that is already running
   * - downloads the new version and shows the message
   * - stores the time of the check
   * - returns the new version, or nothing if the app is up to date
   */
  async function findUpdate() {
    checkRef.current ??= downloadUpdate(update).finally(() => {
      checkRef.current = null;
    });
    const found = await checkRef.current;
    checkedAtRef.current = Date.now();
    if (found?.version !== update?.version) {
      setIsHidden(false);
    }
    setUpdate(found);
    return found;
  }

  /**
   * Checks for a new version if enough time has passed.
   *
   * - shows the postponed message again after its time
   * - compares the clock with the last check, because timers stop while the computer sleeps
   */
  const handleTick = useEffectEvent(async () => {
    const now = Date.now();
    if (now - postponedAtRef.current >= POSTPONE_INTERVAL) {
      setIsHidden(false);
    }
    if (isInstalling || now - checkedAtRef.current < CHECK_INTERVAL) {
      return;
    }
    try {
      await findUpdate();
    } catch (error) {
      console.error("Failed to download the update:", error);
    }
  });

  const handleRequest = useEffectEvent(async () => {
    setIsHidden(false);
    try {
      if (!(await findUpdate())) {
        await message("You have the latest version.", { title: "Sontsa" });
      }
    } catch (error) {
      await showError(error, "Failed to check for updates");
    }
  });

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") {
      return;
    }
    const listener = () => handleTick();
    listener();
    const timer = setInterval(listener, TICK_INTERVAL);
    window.addEventListener("focus", listener);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", listener);
    };
  }, []);

  useEffect(() => {
    const unlisten = listen(UPDATE_CHECK_EVENT, () => handleRequest());
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  /** Saves the changes of the canvas, installs the new version and restarts the app. */
  async function handleRestart() {
    if (!update || isInstalling) {
      return;
    }
    setIsInstalling(true);
    try {
      finishTextInput();
      await flushSnapshots();
      await update.install();
      await invoke("restart");
    } catch (error) {
      setIsInstalling(false);
      await showError(error, "Failed to install the update");
    }
  }

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.code !== "KeyU" ||
      !isCommandHeld(event) ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    if (!event.repeat) {
      handleRestart();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  if (!update || isHidden) {
    return null;
  }

  return (
    <div
      role="status"
      className="fixed bottom-16 left-4 z-10 flex flex-col gap-3 rounded-panel border bg-surface p-4 text-sm shadow-lg"
    >
      <div>
        <p className="font-medium">Version {update.version} is downloaded</p>
        <p className="text-muted">
          Restart to update. Your pictures are saved.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          disabled={isInstalling}
          onClick={() => {
            postponedAtRef.current = Date.now();
            setIsHidden(true);
          }}
        >
          Later
        </Button>
        <Button disabled={isInstalling} onClick={handleRestart}>
          Restart <kbd className="font-sans">{UPDATE_KEYS}</kbd>
        </Button>
      </div>
    </div>
  );
}
