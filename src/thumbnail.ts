import { getPictureFrame } from "@/pictureFrame";
import { renderPng } from "@/png";
import type { Shape } from "@/shapes";

/** Largest side of a thumbnail in pixels: the width of the list on a Retina display. */
const THUMBNAIL_SIDE = 448;

/**
 * Renders a small PNG picture of shapes.
 *
 * - if the picture is taller than it is wide — keeps only its top square
 * - limits the largest side
 */
export function renderThumbnail(shapes: Shape[]) {
  const { bounds, scale } = getPictureFrame(shapes);
  const height = Math.min(bounds.height, bounds.width);
  return renderPng(shapes, {
    bounds: { ...bounds, height },
    scale: Math.min(scale, THUMBNAIL_SIDE / bounds.width),
  });
}
