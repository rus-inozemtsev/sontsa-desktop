/**
 * @see https://platform.claude.com/docs/en/build-with-claude/vision-coordinates
 */
import { type Box, getBounds, getBox, type Point, type Shape } from "@/shapes";

/** Part of the scene that a picture shows and the number of picture pixels per scene unit. */
export type PictureFrame = { bounds: Box; scale: number };

/** Largest side and area of a picture in pixels. */
export type PictureLimits = { side: number; area: number };

/** Limits of a picture that is exported. The canvas draws and encodes pictures of this size. */
export const EXPORT_LIMITS: PictureLimits = { side: 65_535, area: 2 ** 27 };

/** Limits of a picture that Claude processes without resizing, so that its coordinates stay the same. */
export const CLAUDE_LIMITS: PictureLimits = { side: 1540, area: 1_100_000 };

/**
 * Selects the frame of a picture that contains all shapes.
 *
 * - crops the picture to the shapes
 * - selects the scale that keeps the full resolution of the images within the limits
 */
export function getPictureFrame(
  shapes: Shape[],
  { side, area } = EXPORT_LIMITS,
): PictureFrame {
  const bounds = getBounds(shapes);
  const imageScales = shapes
    .filter((shape) => shape.type === "image")
    .map((shape) => shape.crop.width / getBox(shape).width);
  const minScale = imageScales.length > 0 ? 1 : window.devicePixelRatio;
  const scale = Math.min(
    Math.max(minScale, ...imageScales),
    side / Math.max(bounds.width, bounds.height),
    Math.sqrt(area / (bounds.width * bounds.height)),
  );
  return { bounds, scale };
}

/** Converts a point of the scene to picture pixels, rounded to one decimal place. */
export function toPicture({ bounds, scale }: PictureFrame, { x, y }: Point) {
  return {
    x: Math.round((x - bounds.x) * scale * 10) / 10,
    y: Math.round((y - bounds.y) * scale * 10) / 10,
  };
}

/** Converts picture pixels to a point of the scene. */
export function fromPicture({ bounds, scale }: PictureFrame, { x, y }: Point) {
  return { x: x / scale + bounds.x, y: y / scale + bounds.y };
}
