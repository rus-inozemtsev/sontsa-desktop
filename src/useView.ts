/**
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/wheel_event
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/gesturechange_event
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { IS_MAC } from "@/platform";
import type { Box, Point } from "@/shapes";
import { DEFAULT_VIEW, fitView, zoomAt } from "@/view";

/** Change of the zoom exponent per pixel of wheel movement. */
const WHEEL_ZOOM_SPEED = 0.005;

/** Pinch event of WebKit. */
type GestureEvent = UIEvent & {
  scale: number;
  clientX: number;
  clientY: number;
};

/**
 * Controls the visible part of the scene.
 *
 * - wheel — moves the scene
 * - wheel with the Command or the Control key, and pinch — change the scale at the pointer
 * - keyboard shortcuts — show the whole content or its actual size
 * - tracks whether the Space key is held
 */
export function useView(
  canvasRef: RefObject<HTMLElement | null>,
  getContent: () => Box | null,
) {
  const [view, setView] = useState(DEFAULT_VIEW);
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const gestureZoomRef = useRef(1);

  /** Converts window coordinates to canvas coordinates. */
  function toCanvas(event: { clientX: number; clientY: number }): Point {
    const { left, top } = canvasRef.current!.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  }

  /** Shows the whole content. */
  function showAll() {
    const content = getContent();
    setView(
      content
        ? fitView(content, canvasRef.current!.getBoundingClientRect())
        : DEFAULT_VIEW,
    );
  }

  /** Shows the actual size and keeps the center of the canvas in place. */
  function showActualSize() {
    const { width, height } = canvasRef.current!.getBoundingClientRect();
    setView((current) => zoomAt(current, { x: width / 2, y: height / 2 }, 1));
  }

  const handleWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const { deltaX, deltaY } = event;
    if (event.ctrlKey || event.metaKey) {
      const point = toCanvas(event);
      const factor = Math.exp(-deltaY * WHEEL_ZOOM_SPEED);
      setView((current) => zoomAt(current, point, current.zoom * factor));
      return;
    }
    setView((current) => ({
      ...current,
      x: current.x - deltaX,
      y: current.y - deltaY,
    }));
  });

  const handleGestureStart = useEffectEvent((event: Event) => {
    event.preventDefault();
    gestureZoomRef.current = view.zoom;
  });

  const handleGestureChange = useEffectEvent((event: Event) => {
    event.preventDefault();
    const gesture = event as GestureEvent;
    const point = toCanvas(gesture);
    const zoom = gestureZoomRef.current * gesture.scale;
    setView((current) => zoomAt(current, point, zoom));
  });

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.code === "Space" &&
      !(event.target instanceof HTMLTextAreaElement)
    ) {
      event.preventDefault();
      setIsSpaceHeld(true);
      return;
    }
    const isZoomKey = IS_MAC
      ? event.metaKey && !event.ctrlKey
      : event.ctrlKey && !event.metaKey;
    if (!isZoomKey || event.altKey) {
      return;
    }
    if (event.code === "Digit0" && !event.shiftKey) {
      event.preventDefault();
      showAll();
    }
    if (event.code === "Digit1" && event.shiftKey === !IS_MAC) {
      event.preventDefault();
      showActualSize();
    }
  });

  useEffect(() => {
    const canvas = canvasRef.current!;
    function handleKeyUp(event: KeyboardEvent) {
      if (event.code === "Space") {
        setIsSpaceHeld(false);
      }
    }
    function handleBlur() {
      setIsSpaceHeld(false);
    }
    const onWheel = (event: WheelEvent) => handleWheel(event);
    const onGestureStart = (event: Event) => handleGestureStart(event);
    const onGestureChange = (event: Event) => handleGestureChange(event);
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("gesturestart", onGestureStart);
    canvas.addEventListener("gesturechange", onGestureChange);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("gesturestart", onGestureStart);
      canvas.removeEventListener("gesturechange", onGestureChange);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [canvasRef]);

  return { view, setView, isSpaceHeld, toCanvas, showActualSize };
}
