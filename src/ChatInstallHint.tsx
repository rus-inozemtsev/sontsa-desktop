/**
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://v2.tauri.app/plugin/opener/
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage
 */
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";

/** Page with the installation steps of Claude Code. */
const SETUP_URL = "https://code.claude.com/docs/en/setup";

/** Key under which the browser storage keeps the fact that the user closed the hint. */
const CLOSED_KEY = "chat-install-hint-closed";

/**
 * Renders a line that explains how to turn on the chat.
 *
 * - if the Claude desktop app is not installed or the hint was closed — renders nothing
 * - opens the installation page in the browser
 * - on close — hides the hint permanently
 */
export function ChatInstallHint() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(CLOSED_KEY)) {
      return;
    }
    invoke<boolean>("is_scheme_supported", { scheme: "claude" }).then(
      setIsVisible,
      (error) => console.error("Failed to find the Claude app:", error),
    );
  }, []);

  if (!isVisible) {
    return null;
  }

  /** Hides the hint permanently. */
  function handleClose() {
    localStorage.setItem(CLOSED_KEY, "true");
    setIsVisible(false);
  }

  return (
    <div className="absolute right-4 bottom-4 flex items-center gap-1 text-sm text-muted-foreground">
      <p>
        <button
          type="button"
          className="underline"
          onClick={() => openUrl(SETUP_URL).catch(showError)}
        >
          Install Claude Code
        </button>{" "}
        to turn on the chat
      </p>
      <Button
        variant="ghost"
        size="icon-xs"
        title="Do not show again"
        aria-label="Do not show again"
        onClick={handleClose}
      >
        <X />
      </Button>
    </div>
  );
}
