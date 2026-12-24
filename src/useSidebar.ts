/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/MediaQueryList/change_event
 * @see https://react.dev/reference/react/useState
 */
import { useEffect, useState } from "react";

/** Key of the stored state of the panel. */
const HIDDEN_KEY = "pictures-hidden";

/** Tells whether the panel has its own space in the window. Matches the `lg` breakpoint of the styles. */
const wideWindow = matchMedia("(min-width: 64rem)");

/** Tells whether the panel is shown until the user opens or closes it. */
function isShownByDefault() {
  return wideWindow.matches && localStorage.getItem(HIDDEN_KEY) === null;
}

/**
 * Controls the visibility of the panel at the left edge of the window.
 *
 * - wide window — remembers the choice of the user
 * - narrow window — hides the panel until the user opens it over the canvas
 * - `closeOverlay` hides the panel only in a narrow window
 */
export function useSidebar() {
  const [isOpen, setIsOpen] = useState(isShownByDefault);

  useEffect(() => {
    const update = () => setIsOpen(isShownByDefault());
    wideWindow.addEventListener("change", update);
    return () => wideWindow.removeEventListener("change", update);
  }, []);

  /** Shows or hides the panel. */
  function toggle() {
    const isShown = !isOpen;
    setIsOpen(isShown);
    if (!wideWindow.matches) {
      return;
    }
    if (isShown) {
      localStorage.removeItem(HIDDEN_KEY);
    } else {
      localStorage.setItem(HIDDEN_KEY, "true");
    }
  }

  /** Hides the panel if it covers the canvas. */
  function closeOverlay() {
    if (!wideWindow.matches) {
      setIsOpen(false);
    }
  }

  return { isOpen, toggle, closeOverlay };
}
