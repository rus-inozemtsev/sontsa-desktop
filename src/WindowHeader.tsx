/**
 * @see https://v2.tauri.app/learn/window-customization/#macos-transparent-titlebar-with-custom-window-background-color
 * @see https://v2.tauri.app/reference/javascript/api/namespacewindow/#isfullscreen
 */
import { type ReactNode, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { IS_MAC } from "@/platform";

/** Space at the left edge of a header without the window buttons. */
const EDGE_PADDING = "1rem";

/**
 * Tells whether the window takes the full screen.
 *
 * - reads the state at the start
 * - reads it again after each change of the window size
 */
function useFullScreen() {
  const [isFullScreen, setIsFullScreen] = useState(false);

  useEffect(() => {
    function read() {
      getCurrentWindow()
        .isFullscreen()
        .then(setIsFullScreen, (error) =>
          console.error("Failed to read the state of the window:", error),
        );
    }
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  return isFullScreen;
}

/**
 * Renders the header of the window.
 *
 * - moves the window when it is dragged
 * - on macOS — shows the name of the app next to the window buttons
 * - shows the actions at the right edge
 */
export function WindowHeader({ children }: { children: ReactNode }) {
  const isFullScreen = useFullScreen();
  const hasButtons = IS_MAC && !isFullScreen;
  return (
    <header
      data-tauri-drag-region
      className="window-header bg-panel"
      style={hasButtons ? undefined : { paddingLeft: EDGE_PADDING }}
    >
      {IS_MAC && (
        <span data-tauri-drag-region className="window-name">
          Sontsa
        </span>
      )}
      <div className="ml-auto flex gap-1">{children}</div>
    </header>
  );
}
