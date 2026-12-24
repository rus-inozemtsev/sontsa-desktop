/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Path2D/Path2D
 */
import { getCanvasFont } from "@/canvasFont";
import { loadImage } from "@/image";
import { getPictureFrame, type PictureFrame } from "@/pictureFrame";
import {
  getArrowPath,
  getBox,
  getFontSize,
  getStrokePath,
  type Shape,
} from "@/shapes";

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
  context.font = getCanvasFont(getFontSize(shape));
  context.textBaseline = "middle";
  context.fillStyle = shape.color;
  lines.forEach((line, index) => {
    context.fillText(line, x, y + (index + 0.5) * lineHeight);
  });
}

/**
 * Renders shapes to a PNG picture.
 *
 * - loads the images
 * - draws the shapes inside the frame from the bottom layer to the top one
 * - returns the bytes of the picture
 */
export async function renderPng(
  shapes: Shape[],
  { bounds, scale }: PictureFrame = getPictureFrame(shapes),
) {
  const images = new Map<number, HTMLImageElement>();
  for (const shape of shapes) {
    if (shape.type === "image") {
      images.set(shape.id, await loadImage(shape.url));
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bounds.width * scale));
  canvas.height = Math.max(1, Math.round(bounds.height * scale));
  const context = canvas.getContext("2d")!;
  context.scale(scale, scale);
  context.translate(-bounds.x, -bounds.y);
  context.imageSmoothingQuality = "high";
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
