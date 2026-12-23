import { DEFAULT_COLOR } from "@/colors";
import {
  type Box,
  getBox,
  getCorners,
  growShape,
  type ImageShape,
  moveShape,
  type Point,
  type Shape,
  STROKE_WIDTH,
} from "@/shapes";

/** Crop in progress: the image before it and the frame that selects the visible part. */
export type CropDraft = { image: ImageShape; frame: Shape };

/** Returns the frame that selects the visible part of an image. */
export function getFrame({ start, end }: ImageShape): Shape {
  return {
    id: 0,
    type: "rectangle",
    color: DEFAULT_COLOR,
    strokeWidth: STROKE_WIDTH,
    start,
    end,
  };
}

/** Returns an image without its crop: the visible part stays in place. */
export function getUncropped(image: ImageShape): ImageShape {
  const { crop, source } = image;
  const box = getBox(image);
  const scaleX = box.width / crop.width;
  const scaleY = box.height / crop.height;
  return {
    ...image,
    crop: { x: 0, y: 0, ...source },
    ...getCorners({
      x: box.x - crop.x * scaleX,
      y: box.y - crop.y * scaleY,
      width: source.width * scaleX,
      height: source.height * scaleY,
    }),
  };
}

/** Moves a point to the nearest point of a box. */
export function clampPoint({ x, y }: Point, box: Box): Point {
  return {
    x: Math.min(box.x + box.width, Math.max(box.x, x)),
    y: Math.min(box.y + box.height, Math.max(box.y, y)),
  };
}

/** Returns the distances from the sides of a frame to the edges of the uncropped image. */
function getFreeSpace(image: ImageShape, frame: Shape) {
  const outer = getBox(getUncropped(image));
  const inner = getBox(frame);
  return {
    left: inner.x - outer.x,
    top: inner.y - outer.y,
    right: outer.x + outer.width - inner.x - inner.width,
    bottom: outer.y + outer.height - inner.y - inner.height,
  };
}

/** Tells whether a frame has space on the screen to move inside the uncropped image. */
export function isFrameMovable(image: ImageShape, frame: Shape, zoom: number) {
  const { left, top, right, bottom } = getFreeSpace(image, frame);
  return Math.max(left + right, top + bottom) * zoom >= 1;
}

/** Moves a frame and keeps it inside the uncropped image. */
export function moveFrame(
  image: ImageShape,
  frame: Shape,
  dx: number,
  dy: number,
) {
  const { left, top, right, bottom } = getFreeSpace(image, frame);
  return moveShape(
    frame,
    Math.min(right, Math.max(-left, dx)),
    Math.min(bottom, Math.max(-top, dy)),
  );
}

/** Moves the bottom right corner of a frame and keeps the frame inside the uncropped image. */
export function growFrame(
  image: ImageShape,
  frame: Shape,
  dx: number,
  dy: number,
): Shape {
  const grown = growShape(frame, dx, dy);
  const box = getBox(getUncropped(image));
  return {
    ...grown,
    start: clampPoint(grown.start, box),
    end: clampPoint(grown.end, box),
  };
}

/**
 * Crops an image to a frame.
 *
 * - converts the frame to pixels of the source image
 * - rounds it to whole pixels
 * - places the visible part where it was before the crop
 */
export function cropImage(image: ImageShape, frame: Shape): ImageShape {
  const full = getUncropped(image);
  const { source } = full;
  const fullBox = getBox(full);
  const scaleX = fullBox.width / source.width;
  const scaleY = fullBox.height / source.height;
  const box = getBox(frame);
  const left = Math.min(
    source.width - 1,
    Math.round((box.x - fullBox.x) / scaleX),
  );
  const top = Math.min(
    source.height - 1,
    Math.round((box.y - fullBox.y) / scaleY),
  );
  const right = Math.round((box.x + box.width - fullBox.x) / scaleX);
  const bottom = Math.round((box.y + box.height - fullBox.y) / scaleY);
  const crop = {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
  return {
    ...full,
    crop,
    ...getCorners({
      x: fullBox.x + crop.x * scaleX,
      y: fullBox.y + crop.y * scaleY,
      width: crop.width * scaleX,
      height: crop.height * scaleY,
    }),
  };
}
