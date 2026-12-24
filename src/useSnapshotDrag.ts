/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Document/elementFromPoint
 * @see https://react.dev/reference/react/useState
 */
import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";

/** Distance that the pointer passes before a press becomes a drag, in pixels. */
const DRAG_THRESHOLD = 5;

/** Selector of the element that shows the canvas. */
const CANVAS_SELECTOR = "[data-canvas]";

/** Position of the pointer in the window. */
export type PointerPosition = { clientX: number; clientY: number };

/** Position of the dragged picture and whether it can be dropped there. */
type SnapshotDrag = PointerPosition & { isOverCanvas: boolean };

/** Returns the position of the pointer and tells whether the canvas is under it. */
function locate({ clientX, clientY }: PointerPosition): SnapshotDrag {
  const target = document.elementFromPoint(clientX, clientY);
  const isOverCanvas = Boolean(target?.closest(CANVAS_SELECTOR));
  return { clientX, clientY, isOverCanvas };
}

/**
 * Lets the user drag a saved picture from the list to the canvas.
 *
 * - starts after the pointer passes the threshold, except for a touch, which scrolls the list
 * - directs all pointer events to the picture during the drag
 * - release over the canvas — passes the position to the callback
 * - release in another place or Escape — cancels the drag
 * - ignores the click that ends a drag
 */
export function useSnapshotDrag(onDrop: (position: PointerPosition) => void) {
  const pressRef = useRef<PointerPosition | null>(null);
  const isClickIgnoredRef = useRef(false);
  const [drag, setDrag] = useState<SnapshotDrag | null>(null);
  const isDragging = drag !== null;

  /** Finishes the drag. */
  function stop() {
    pressRef.current = null;
    setDrag(null);
  }

  useEffect(() => {
    if (!isDragging) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        stop();
      }
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isDragging]);

  const handlers = {
    onPointerDown(event: PointerEvent) {
      isClickIgnoredRef.current = false;
      if (event.button === 0 && event.pointerType !== "touch") {
        pressRef.current = { clientX: event.clientX, clientY: event.clientY };
      }
    },
    onPointerMove(event: PointerEvent) {
      const press = pressRef.current;
      if (!press) {
        return;
      }
      if (event.buttons === 0) {
        stop();
        return;
      }
      const distance = Math.hypot(
        event.clientX - press.clientX,
        event.clientY - press.clientY,
      );
      if (!isDragging && distance < DRAG_THRESHOLD) {
        return;
      }
      if (!isDragging) {
        event.currentTarget.setPointerCapture(event.pointerId);
        isClickIgnoredRef.current = true;
      }
      setDrag(locate(event));
    },
    onPointerUp(event: PointerEvent) {
      stop();
      if (isDragging && locate(event).isOverCanvas) {
        onDrop({ clientX: event.clientX, clientY: event.clientY });
      }
    },
    onPointerCancel: stop,
    onClickCapture(event: MouseEvent) {
      if (isClickIgnoredRef.current) {
        isClickIgnoredRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };

  return { drag, handlers };
}
