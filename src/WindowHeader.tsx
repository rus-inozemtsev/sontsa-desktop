/**
 * @see https://v2.tauri.app/learn/window-customization/#macos-transparent-titlebar-with-custom-window-background-color
 * @see https://v2.tauri.app/reference/javascript/api/namespacewindow/#isfullscreen
 */
import { useEffect, useState } from "react";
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
 * Renders the header that replaces the system title bar on macOS.
 *
 * - moves the window when it is dragged
 * - leaves space for the window buttons
 * - shows the name of the app next to them if there is enough space
 */
export function WindowHeader({ hasName }: { hasName: boolean }) {
  const isFullScreen = useFullScreen();
  if (!IS_MAC) {
    return null;
  }
  return (
    <header
      data-tauri-drag-region
      className="window-header -mx-2"
      style={isFullScreen ? { paddingLeft: EDGE_PADDING } : undefined}
    >
      {hasName && (
        <span data-tauri-drag-region className="window-name">
          Sontsa
        </span>
      )}
    </header>
  );
}
