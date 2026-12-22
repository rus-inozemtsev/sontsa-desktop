/**
 * @see https://v2.tauri.app/plugin/updater/
 * @see https://v2.tauri.app/plugin/dialog/
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://react.dev/reference/react/useEffect
 * @see https://vite.dev/guide/env-and-mode.html
 */
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { message } from "@tauri-apps/plugin-dialog";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { Button } from "@/components/ui/button";

/** Time between two checks for a new version, in milliseconds. */
const CHECK_INTERVAL = 60 * 60 * 1000;

/**
 * Downloads a new version if there is one.
 *
 * - checks the latest release
 * - downloads the update and verifies its signature
 * - returns the update, or nothing if the app is up to date
 */
async function downloadUpdate() {
  const update = await check();
  await update?.download();
  return update;
}

/**
 * Renders a message about a downloaded new version.
 *
 * - checks for a new version at the start and at a regular interval
 * - downloads it in the background and shows the message
 * - on "Restart" — installs the new version and restarts the app
 * - on "Later" — hides the message until the next start
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [isHidden, setIsHidden] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD || update) {
      return;
    }
    let isChecking = false;
    async function run() {
      if (isChecking) {
        return;
      }
      isChecking = true;
      try {
        setUpdate(await downloadUpdate());
      } catch (error) {
        console.error("Failed to download the update:", error);
      } finally {
        isChecking = false;
      }
    }
    run();
    const timer = setInterval(run, CHECK_INTERVAL);
    return () => clearInterval(timer);
  }, [update]);

  if (!update || isHidden) {
    return null;
  }

  /** Installs the new version and restarts the app. */
  async function handleRestart() {
    setIsInstalling(true);
    try {
      await update!.install();
      await invoke("restart");
    } catch (error) {
      setIsInstalling(false);
      await message(String(error), {
        title: "Failed to install the update",
        kind: "error",
      });
    }
  }

  return (
    <div
      role="status"
      className="fixed right-4 bottom-4 flex flex-col gap-3 rounded-lg border bg-background p-4 text-sm shadow-lg"
    >
      <div>
        <p className="font-medium">Version {update.version} is downloaded</p>
        <p className="text-muted-foreground">
          Restart to update. Save your picture first.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          disabled={isInstalling}
          onClick={() => setIsHidden(true)}
        >
          Later
        </Button>
        <Button disabled={isInstalling} onClick={handleRestart}>
          Restart
        </Button>
      </div>
    </div>
  );
}
