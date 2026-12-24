/**
 * @see https://react.dev/reference/react-dom/flushSync
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/blur
 */
import { flushSync } from "react-dom";

/** Moves the focus away from the text field, which finishes the text input. */
export function finishTextInput() {
  flushSync(() => (document.activeElement as HTMLElement | null)?.blur());
}
