/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/MediaQueryList/change_event
 * @see https://react.dev/reference/react/useState
 */
import { useEffect, useState } from "react";

/** Key of the stored state of the panel. */
const COMPACT_KEY = "sidebar-compact";

/** Tells whether the wide panel has its own space in the window. Matches the `lg` breakpoint of the styles. */
const wideWindow = matchMedia("(min-width: 64rem)");

/** Tells whether the panel is wide until the user changes it. */
function isWideByDefault() {
  return wideWindow.matches && localStorage.getItem(COMPACT_KEY) === null;
}

/**
 * Controls the width of the panel at the left edge of the window.
 *
 * - wide window — remembers the choice of the user
 * - narrow window — keeps the panel compact until the user opens it over the canvas
 * - `closeOverlay` makes the panel compact only in a narrow window
 */
export function useSidebar() {
  const [isWide, setIsWide] = useState(isWideByDefault);

  useEffect(() => {
    const update = () => setIsWide(isWideByDefault());
    wideWindow.addEventListener("change", update);
    return () => wideWindow.removeEventListener("change", update);
  }, []);

  /** Switches the panel between the wide and the compact form. */
  function toggle() {
    const isNextWide = !isWide;
    setIsWide(isNextWide);
    if (!wideWindow.matches) {
      return;
    }
    if (isNextWide) {
      localStorage.removeItem(COMPACT_KEY);
    } else {
      localStorage.setItem(COMPACT_KEY, "true");
    }
  }

  /** Makes the panel compact if it covers the canvas. */
  function closeOverlay() {
    if (!wideWindow.matches) {
      setIsWide(false);
    }
  }

  return { isWide, toggle, closeOverlay };
}
