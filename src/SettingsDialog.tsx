/**
 * @see https://v2.tauri.app/develop/calling-frontend/
 * @see https://v2.tauri.app/plugin/opener/
 * @see https://react.dev/reference/react/useEffect
 */
import { useEffect, useState } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setTheme, THEMES, useTheme } from "@/appearance";
import { showError } from "@/error";
import { RetentionField } from "@/RetentionField";
import { setLaunchAtLogin, setShortcut, useSettings } from "@/settings";
import { ShortcutField } from "@/ShortcutField";
import { GLOBAL_ACTIONS, isSettingsShortcut } from "@/shortcuts";
import { UPDATE_CHECK_EVENT } from "@/UpdateBanner";
import { WindowDialog } from "@/WindowDialog";

/** Address of the documentation. */
const DOCS_URL = "https://plotno.by/docs/sontsa";

/** Event that asks to open the settings. */
const SETTINGS_EVENT = "settings-requested";

/**
 * Renders the button that opens the settings.
 *
 * - opens the settings also on a request from the menu bar
 * - changes the global shortcuts and shows the error if the keys are not available
 * - changes the color theme
 * - changes the time during which the pictures are kept
 * - turns the launch at login on or off
 * - shows the version, opens the documentation and checks for updates
 */
export function SettingsDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState("");
  const activeTheme = useTheme();
  const { shortcuts, isLaunchedAtLogin, version } = useSettings();

  useEffect(() => {
    const unlisten = listen(SETTINGS_EVENT, () => setIsOpen(true));
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  /** Applies a change and shows its error. */
  async function change(run: () => Promise<void>) {
    setError("");
    try {
      await run();
    } catch (cause) {
      setError(String(cause));
    }
  }

  /** Closes the settings and asks to check for a new version. */
  async function checkForUpdates() {
    setIsOpen(false);
    try {
      await emit(UPDATE_CHECK_EVENT);
    } catch (cause) {
      await showError(cause, "Failed to check for updates");
    }
  }

  return (
    <WindowDialog
      title="Settings"
      Icon={Settings}
      isOpen={isOpen}
      onOpenChange={(next) => {
        setError("");
        setIsOpen(next);
      }}
      isShortcut={isSettingsShortcut}
    >
      <div className="flex flex-col divide-y *:py-4 *:first:pt-0 *:last:pb-0">
        <section className="flex flex-col gap-2">
          <h3 className="pb-1 font-semibold">Keys in any app</h3>
          {GLOBAL_ACTIONS.map(({ id, action }) => (
            <ShortcutField
              key={id}
              action={action}
              shortcut={shortcuts[id] ?? ""}
              onChange={(shortcut) => change(() => setShortcut(id, shortcut))}
            />
          ))}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
        </section>
        <section className="flex items-center gap-3">
          <h3 className="mr-auto font-semibold">Theme</h3>
          <div role="group" aria-label="Theme" className="flex gap-1">
            {THEMES.map(({ theme, label }) => (
              <Button
                key={theme}
                variant={theme === activeTheme ? "active" : "ghost"}
                size="sm"
                aria-pressed={theme === activeTheme}
                onClick={() => setTheme(theme)}
              >
                {label}
              </Button>
            ))}
          </div>
        </section>
        <RetentionField onChange={change} />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            tabIndex={0}
            checked={isLaunchedAtLogin}
            onChange={({ target }) =>
              change(() => setLaunchAtLogin(target.checked))
            }
            className="size-4 accent-foreground outline-none focus-visible:ring-3 focus-visible:ring-foreground/30"
          />
          Open at login
        </label>
        <section className="flex items-center gap-2">
          <span className="mr-auto text-muted">Sontsa {version}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              openUrl(DOCS_URL).catch((cause) =>
                showError(cause, "Failed to open the documentation"),
              )
            }
          >
            Docs
          </Button>
          <Button variant="outline" size="sm" onClick={checkForUpdates}>
            Check for updates
          </Button>
        </section>
      </div>
    </WindowDialog>
  );
}
