/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Navigator/userAgent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/metaKey
 */

/** Tells whether the app runs on macOS. */
export const IS_MAC = navigator.userAgent.includes("Mac");

/** Tells whether only the main modifier key of the system is held: Command on macOS, Control on Windows. Ignores Alt and Shift. */
export function isCommandHeld(
  event: Pick<KeyboardEvent, "metaKey" | "ctrlKey">,
) {
  return IS_MAC
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}
