import type { Shape } from "@/shapes";

/** Current shapes with the states to which the user can go back and forward. The nearest state is the last one. */
export type History = {
  past: Shape[][];
  present: Shape[];
  future: Shape[][];
};

/** Tells whether two shapes have the same properties and the same position. */
function isSameShape(first: Shape, second: Shape) {
  const { start, end, ...style } = first;
  return (
    start.x === second.start.x &&
    start.y === second.start.y &&
    end.x === second.end.x &&
    end.y === second.end.y &&
    Object.entries(style).every(
      ([key, value]) => second[key as keyof Shape] === value,
    )
  );
}

/** Tells whether two states show the same picture. */
function isSameState(first: Shape[], second: Shape[]) {
  return (
    first.length === second.length &&
    first.every((shape, index) => isSameShape(shape, second[index]))
  );
}

/**
 * Adds a new state.
 *
 * - no visible change — only replaces the current state
 * - continuation of the last change — replaces the current state and clears the undone states
 * - otherwise — keeps the previous state to go back to and clears the undone states
 */
export function record(
  history: History,
  shapes: Shape[],
  isContinuation: boolean,
): History {
  if (isSameState(history.present, shapes)) {
    return { ...history, present: shapes };
  }
  const past = isContinuation
    ? history.past
    : [...history.past, history.present];
  return { past, present: shapes, future: [] };
}

/** Goes one state back, or returns the same history if there is no such state. */
export function undo(history: History): History {
  const { past, present, future } = history;
  return past.length > 0
    ? {
        past: past.slice(0, -1),
        present: past[past.length - 1],
        future: [...future, present],
      }
    : history;
}

/** Goes one state forward, or returns the same history if there is no such state. */
export function redo(history: History): History {
  const { past, present, future } = history;
  return future.length > 0
    ? {
        past: [...past, present],
        present: future[future.length - 1],
        future: future.slice(0, -1),
      }
    : history;
}
