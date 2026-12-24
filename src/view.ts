import type { Box, Point, Size } from "@/shapes";

/** Position of the scene origin in the canvas and the scale of the scene. */
export type View = { x: number; y: number; zoom: number };

/** View that shows the scene at its actual size. */
export const DEFAULT_VIEW: View = { x: 0, y: 0, zoom: 1 };

const MIN_ZOOM = 0.02;

const MAX_ZOOM = 16;

/** Space between the content and the top and side edges of the canvas. */
const MARGIN = 24;

/** Space below the content for the controls at the bottom of the canvas. */
const BOTTOM_MARGIN = 72;

/** Returns the size of the canvas area that the content can take. */
function getFreeSize(canvas: Size): Size {
  return {
    width: canvas.width - 2 * MARGIN,
    height: canvas.height - MARGIN - BOTTOM_MARGIN,
  };
}

/** Converts a point of the canvas to scene coordinates. */
export function toScene({ x, y, zoom }: View, point: Point): Point {
  return { x: (point.x - x) / zoom, y: (point.y - y) / zoom };
}

/**
 * Changes the scale of the scene.
 *
 * - limits the scale
 * - keeps the scene point under the given canvas point in place
 */
export function zoomAt(view: View, point: Point, zoom: number): View {
  const limited = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const { x, y } = toScene(view, point);
  return {
    x: point.x - x * limited,
    y: point.y - y * limited,
    zoom: limited,
  };
}

/** Tells whether a box of the given size fits into the canvas at a scale. */
export function isFitting(box: Size, canvas: Size, zoom: number) {
  const free = getFreeSize(canvas);
  return box.width * zoom <= free.width && box.height * zoom <= free.height;
}

/**
 * Returns the view that shows a whole box.
 *
 * - selects the largest scale at which the box fits, up to its actual size
 * - places the box in the center of the area above the controls
 */
export function fitView(box: Box, canvas: Size): View {
  const free = getFreeSize(canvas);
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(1, free.width / box.width, free.height / box.height),
  );
  return {
    x: MARGIN + (free.width - box.width * zoom) / 2 - box.x * zoom,
    y: MARGIN + (free.height - box.height * zoom) / 2 - box.y * zoom,
    zoom,
  };
}
