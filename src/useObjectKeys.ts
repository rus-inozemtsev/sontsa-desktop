/**
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key
 */
import { useEffect, useEffectEvent } from "react";
import type { Point } from "@/shapes";

/** Directions of the arrow keys. */
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** Pressed arrow key: its direction and whether the Shift and the Alt keys are held. */
export type ArrowPress = {
  direction: Point;
  isFast: boolean;
  isResizing: boolean;
};

type ObjectKeysOptions = {
  onStep: (offset: number) => boolean;
  onArrow: (press: ArrowPress) => void;
  onArrowEnd: () => void;
  onEnter: () => void;
};

/**
 * Lets the user control the objects of the canvas with the keyboard while no control has the focus.
 *
 * - Tab or Shift+Tab — goes to the next or the previous object, or moves the focus if the callback returns false
 * - arrow key — passes the direction to the callback until a key is released
 * - Enter — calls the callback
 */
export function useObjectKeys({
  onStep,
  onArrow,
  onArrowEnd,
  onEnter,
}: ObjectKeysOptions) {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.target !== document.body || event.metaKey || event.ctrlKey) {
      return;
    }
    const direction = ARROWS[event.key];
    if (direction) {
      event.preventDefault();
      onArrow({
        direction,
        isFast: event.shiftKey,
        isResizing: event.altKey,
      });
      return;
    }
    if (event.altKey) {
      return;
    }
    if (event.key === "Tab" && onStep(event.shiftKey ? -1 : 1)) {
      event.preventDefault();
    }
    if (event.key === "Enter" && !event.shiftKey && !event.repeat) {
      event.preventDefault();
      onEnter();
    }
  });

  const handleEnd = useEffectEvent(() => onArrowEnd());

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    const onEnd = () => handleEnd();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onEnd);
    window.addEventListener("blur", onEnd);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onEnd);
      window.removeEventListener("blur", onEnd);
    };
  }, []);
}
