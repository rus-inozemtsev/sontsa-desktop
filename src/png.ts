/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Path2D/Path2D
 * @see https://www.w3.org/TR/png-3/#5Chunk-layout
 * @see https://www.w3.org/TR/png-3/#11pHYs
 */
import {
  getArrowPath,
  getBounds,
  getBox,
  getFontSize,
  getStrokePath,
  type Shape,
} from "@/shapes";
import { IS_MAC } from "@/platform";

/** Largest side of the picture in pixels. */
const MAX_SIDE = 8192;

/** Length of the signature at the start of a PNG file, in bytes. */
const PNG_SIGNATURE_LENGTH = 8;

/** Length of the fields of a PNG chunk other than its data, in bytes. */
const CHUNK_OVERHEAD = 12;

/** Pixel density that macOS writes to screenshots of Retina displays, in pixels per meter. */
const RETINA_DENSITY = 5669;

/** Number of image pixels per screen point on a Retina display. */
const RETINA_SCALE = 2;

/**
 * Returns the number of pixels per screen point of an image.
 *
 * - reads the chunks of the PNG file up to the pixel density
 * - density of a Retina display — returns the scale of this display
 * - otherwise on macOS — returns 1
 * - otherwise on Windows — returns the scale of the display
 */
export async function getPixelScale(url: string) {
  const defaultScale = IS_MAC ? 1 : window.devicePixelRatio;
  const data = new DataView(await (await fetch(url)).arrayBuffer());
  let offset = PNG_SIGNATURE_LENGTH;
  if (data.byteLength < offset || data.getUint32(0) !== 0x89504e47) {
    return defaultScale;
  }
  while (offset + CHUNK_OVERHEAD <= data.byteLength) {
    const length = data.getUint32(offset);
    const type = String.fromCharCode(
      ...new Uint8Array(data.buffer, offset + 4, 4),
    );
    if (type === "pHYs") {
      return data.getUint32(offset + 8) === RETINA_DENSITY
        ? RETINA_SCALE
        : defaultScale;
    }
    offset += length + CHUNK_OVERHEAD;
  }
  return defaultScale;
}

/** Loads an image. */
async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Returns the outline of a drawn shape. */
function getOutline(shape: Shape) {
  const { x, y, width, height } = getBox(shape);
  const { start, end } = shape;
  const path = new Path2D();
  switch (shape.type) {
    case "pen":
      return new Path2D(getStrokePath(shape, shape.points));
    case "arrow":
      return new Path2D(getArrowPath(shape, shape.strokeWidth));
    case "line":
      path.moveTo(start.x, start.y);
      path.lineTo(end.x, end.y);
      break;
    case "rectangle":
      path.rect(x, y, width, height);
      break;
    case "ellipse":
      path.ellipse(
        x + width / 2,
        y + height / 2,
        width / 2,
        height / 2,
        0,
        0,
        2 * Math.PI,
      );
      break;
  }
  return path;
}

/** Draws a text line by line inside its bounding box. */
function drawText(
  context: CanvasRenderingContext2D,
  shape: Shape & { type: "text" },
) {
  const { x, y, height } = getBox(shape);
  const lines = shape.text.split("\n");
  const lineHeight = height / lines.length;
  context.font = `${getFontSize(shape)}px ${getComputedStyle(document.body).fontFamily}`;
  context.textBaseline = "middle";
  context.fillStyle = shape.color;
  lines.forEach((line, index) => {
    context.fillText(line, x, y + (index + 0.5) * lineHeight);
  });
}

/**
 * Renders shapes to a PNG picture.
 *
 * - crops the picture to the shapes
 * - selects the scale that keeps the full resolution of the images
 * - draws the shapes from the bottom layer to the top one
 * - returns the bytes of the picture
 */
export async function renderPng(shapes: Shape[]) {
  const images = new Map<number, HTMLImageElement>();
  for (const shape of shapes) {
    if (shape.type === "image") {
      images.set(shape.id, await loadImage(shape.url));
    }
  }

  const bounds = getBounds(shapes);
  const imageScales = shapes
    .filter((shape) => shape.type === "image")
    .map((shape) => shape.crop.width / getBox(shape).width);
  const minScale = imageScales.length > 0 ? 1 : window.devicePixelRatio;
  const scale = Math.min(
    Math.max(minScale, ...imageScales),
    MAX_SIDE / Math.max(bounds.width, bounds.height),
  );

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(bounds.height * scale);
  const context = canvas.getContext("2d")!;
  context.scale(scale, scale);
  context.translate(-bounds.x, -bounds.y);
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const shape of shapes) {
    if (shape.type === "image") {
      const { x, y, width, height } = getBox(shape);
      const { crop } = shape;
      context.drawImage(
        images.get(shape.id)!,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        x,
        y,
        width,
        height,
      );
    } else if (shape.type === "text") {
      drawText(context, shape);
    } else {
      context.strokeStyle = shape.color;
      context.lineWidth = shape.strokeWidth;
      context.stroke(getOutline(shape));
    }
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) {
    throw new Error("The picture cannot be encoded");
  }
  return blob.arrayBuffer();
}
