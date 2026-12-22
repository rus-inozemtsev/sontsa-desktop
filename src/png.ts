/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Path2D/Path2D
 */
import {
  ARROWHEAD_LENGTH,
  getArrowPath,
  getBox,
  getStrokePath,
  LINE_HEIGHT,
  type Shape,
  STROKE_WIDTH,
} from "@/shapes";

/** Largest side of the picture in pixels. */
const MAX_SIDE = 8192;

/** Loads an image. */
async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** Returns the space that a shape takes outside its bounding box. */
function getOverflow(shape: Shape) {
  switch (shape.type) {
    case "image":
    case "text":
      return 0;
    case "arrow":
      return ARROWHEAD_LENGTH;
    default:
      return STROKE_WIDTH / 2;
  }
}

/**
 * Returns the smallest box that contains all shapes.
 *
 * - extends the bounding box of each shape by its overflow
 * - joins the extended boxes
 */
function getBounds(shapes: Shape[]) {
  const boxes = shapes.map((shape) => {
    const { x, y, width, height } = getBox(shape);
    const overflow = getOverflow(shape);
    return {
      left: x - overflow,
      top: y - overflow,
      right: x + width + overflow,
      bottom: y + height + overflow,
    };
  });
  const x = Math.min(...boxes.map(({ left }) => left));
  const y = Math.min(...boxes.map(({ top }) => top));
  return {
    x,
    y,
    width: Math.max(...boxes.map(({ right }) => right)) - x,
    height: Math.max(...boxes.map(({ bottom }) => bottom)) - y,
  };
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
      return new Path2D(getArrowPath(shape));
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
  context.font = `${lineHeight / LINE_HEIGHT}px ${getComputedStyle(document.body).fontFamily}`;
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
  const imageScales = shapes.map(
    (shape) =>
      (images.get(shape.id)?.naturalWidth ?? 0) / (getBox(shape).width || 1),
  );
  const scale = Math.min(
    Math.max(window.devicePixelRatio, ...imageScales),
    MAX_SIDE / Math.max(bounds.width, bounds.height),
  );

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bounds.width * scale);
  canvas.height = Math.round(bounds.height * scale);
  const context = canvas.getContext("2d")!;
  context.scale(scale, scale);
  context.translate(-bounds.x, -bounds.y);
  context.lineWidth = STROKE_WIDTH;
  context.lineCap = "round";
  context.lineJoin = "round";

  for (const shape of shapes) {
    if (shape.type === "image") {
      const { x, y, width, height } = getBox(shape);
      context.drawImage(images.get(shape.id)!, x, y, width, height);
    } else if (shape.type === "text") {
      drawText(context, shape);
    } else {
      context.strokeStyle = shape.color;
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
