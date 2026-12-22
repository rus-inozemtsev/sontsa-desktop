/**
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import { useEffect, useEffectEvent, useRef } from "react";
import { type History, record, redo, undo } from "@/history";
import { IS_MAC } from "@/platform";
import type { Shape } from "@/shapes";

/**
 * Returns the history action of a pressed shortcut.
 *
 * - Command or Control with Z — undo
 * - the same with Shift, or Control with Y on Windows — redo
 */
export function getHistoryAction(
  event: Pick<
    KeyboardEvent,
    "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey"
  >,
) {
  const isModified = IS_MAC
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
  if (!isModified || event.altKey) {
    return null;
  }
  if (event.code === "KeyZ") {
    return event.shiftKey ? redo : undo;
  }
  return event.code === "KeyY" && !IS_MAC && !event.shiftKey ? redo : null;
}

/** Tells whether the target of an event is a text field with a text, which has its own history. */
export function isFilledField(target: EventTarget | null) {
  return target instanceof HTMLTextAreaElement && target.value !== "";
}

/**
 * Lets the user undo and redo the changes of the shapes with the keyboard.
 *
 * - records the shapes after each finished change
 * - joins the consecutive changes that have the same group
 * - restores the shapes when a shortcut is pressed outside a filled text field
 */
export function useHistory(
  shapes: Shape[],
  isChanging: boolean,
  getGroup: () => number | null,
  onRestore: (shapes: Shape[]) => void,
) {
  const historyRef = useRef<History>({ past: [], present: shapes, future: [] });
  const groupRef = useRef<number | null>(null);

  const recordShapes = useEffectEvent(() => {
    const { present } = historyRef.current;
    if (isChanging || shapes === present) {
      return;
    }
    const group = getGroup();
    historyRef.current = record(
      historyRef.current,
      shapes,
      group !== null && group === groupRef.current,
    );
    groupRef.current = group;
  });

  useEffect(() => {
    recordShapes();
  }, [shapes, isChanging]);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const action = getHistoryAction(event);
    if (!action || isFilledField(event.target)) {
      return;
    }
    event.preventDefault();
    if (isChanging) {
      return;
    }
    historyRef.current = action(historyRef.current);
    groupRef.current = null;
    onRestore(historyRef.current.present);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
