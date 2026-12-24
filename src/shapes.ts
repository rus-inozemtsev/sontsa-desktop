/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/measureText
 */
import { getCanvasFont } from "@/canvasFont";

export type Point = { x: number; y: number };

export type Size = { width: number; height: number };

export type Box = Point & Size;

type ShapeBase = { id: number; start: Point; end: Point; color: string };

/** Types of shapes that are defined by the start and the end of a drag. */
export type DrawnType = "arrow" | "line" | "rectangle" | "ellipse";

export type Shape = ShapeBase &
  (
    | { type: DrawnType; strokeWidth: number }
    | { type: "pen"; strokeWidth: number; points: Point[] }
    | { type: "text"; text: string }
    | { type: "image"; url: string; source: Size; crop: Box }
  );

/** Image with the size of its source and the visible part of it, in pixels. */
export type ImageShape = Extract<Shape, { type: "image" }>;

export type Tool = "select" | "text" | "pen" | DrawnType;

type Edge = "start" | "end";

/** Point of a shape that resizes it: the shape points that provide each coordinate. */
export type Handle = { x: Edge; y: Edge };

/** Font size of a new text on the screen. */
export const FONT_SIZE = 24;

/** Line height of a text relative to its font size. */
export const LINE_HEIGHT = 1.25;

/** Width of the outline of a new shape on the screen. */
export const STROKE_WIDTH = 4;

/** Smallest side of a new shape on the screen. */
const MIN_SIZE = 4;

/** Size on the screen of a shape that is added with the keyboard. */
const DEFAULT_SIZE: Size = { width: 160, height: 100 };

/** Length of the lines that form an arrowhead relative to the outline width. */
const ARROWHEAD_RATIO = 4.5;

/** Angle between an arrow and each line of its arrowhead, in radians. */
const ARROWHEAD_ANGLE = Math.PI / 6;

/** Handle that moves the end point of a shape. */
export const END_HANDLE: Handle = { x: "end", y: "end" };

const LINE_HANDLES: Handle[] = [{ x: "start", y: "start" }, END_HANDLE];

const BOX_HANDLES: Handle[] = [
  ...LINE_HANDLES,
  { x: "start", y: "end" },
  { x: "end", y: "start" },
];

/** Tells whether a shape is defined by two points and not by a box. */
export function isLinear(shape: Shape) {
  return shape.type === "line" || shape.type === "arrow";
}

/** Returns the handles that resize a shape. */
export function getHandles(shape: Shape) {
  return isLinear(shape) ? LINE_HANDLES : BOX_HANDLES;
}

/** Returns the position of a handle. */
export function getHandlePoint(shape: Shape, handle: Handle): Point {
  return { x: shape[handle.x].x, y: shape[handle.y].y };
}

/** Returns the bounding box of a shape. */
export function getBox({ start, end }: Shape): Box {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

/** Returns the start and the end of a shape that fills a box. */
export function getCorners({ x, y, width, height }: Box) {
  return { start: { x, y }, end: { x: x + width, y: y + height } };
}

/** Returns the font size of a text. */
export function getFontSize(shape: Shape & { type: "text" }) {
  const lineHeight = getBox(shape).height / shape.text.split("\n").length;
  return lineHeight / LINE_HEIGHT;
}

/** Tells whether both sides of a shape on the screen are smaller than the smallest side. */
export function isTooSmall(shape: Shape, zoom: number) {
  const { width, height } = getBox(shape);
  return width * zoom < MIN_SIZE && height * zoom < MIN_SIZE;
}

/** Returns the space that a shape takes outside its bounding box. */
function getOverflow(shape: Shape) {
  switch (shape.type) {
    case "image":
    case "text":
      return 0;
    case "arrow":
      return ARROWHEAD_RATIO * shape.strokeWidth;
    default:
      return shape.strokeWidth / 2;
  }
}

/**
 * Returns the smallest box that contains all shapes.
 *
 * - extends the bounding box of each shape by its overflow
 * - joins the extended boxes
 */
export function getBounds(shapes: Shape[]): Box {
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

/** Moves a shape by an offset. */
export function moveShape(shape: Shape, dx: number, dy: number): Shape {
  return {
    ...shape,
    start: { x: shape.start.x + dx, y: shape.start.y + dy },
    end: { x: shape.end.x + dx, y: shape.end.y + dy },
  };
}

/** Returns the points that define the position of a shape: both ends of a line, or the top left and the bottom right corner. */
export function getPosition(shape: Shape) {
  const { start, end } = shape;
  return isLinear(shape) ? { start, end } : getCorners(getBox(shape));
}

/**
 * Places a shape at a position.
 *
 * - line, arrow, rectangle or ellipse with both points — changes both points
 * - otherwise — moves the whole shape to the start point and keeps its size
 */
export function placeShape(shape: Shape, start: Point, end?: Point): Shape {
  const canResize =
    isLinear(shape) || shape.type === "rectangle" || shape.type === "ellipse";
  if (end && canResize) {
    return { ...shape, start, end };
  }
  const position = getPosition(shape);
  return moveShape(
    shape,
    start.x - position.start.x,
    start.y - position.start.y,
  );
}

/**
 * Returns the width-to-height ratio that a shape keeps while it is resized.
 *
 * - text and image — their current ratio
 * - rectangle and ellipse — equal sides if the Shift key is pressed
 * - otherwise — no ratio
 */
function getLockedRatio(shape: Shape, isShiftPressed: boolean) {
  if (shape.type === "text" || shape.type === "image") {
    const { width, height } = getBox(shape);
    return width / height;
  }
  if (
    isShiftPressed &&
    (shape.type === "rectangle" || shape.type === "ellipse")
  ) {
    return 1;
  }
  return null;
}

/**
 * Moves a handle of a shape to a point.
 *
 * - keeps the opposite handle in place
 * - if the ratio is locked — moves the point to the nearest larger box with this ratio
 * - returns the resized shape
 */
export function resizeShape(
  shape: Shape,
  handle: Handle,
  pointer: Point,
  isShiftPressed: boolean,
): Shape {
  let { x, y } = pointer;
  const ratio = getLockedRatio(shape, isShiftPressed);
  if (ratio !== null) {
    const anchor = getHandlePoint(shape, {
      x: handle.x === "start" ? "end" : "start",
      y: handle.y === "start" ? "end" : "start",
    });
    const width = Math.max(
      Math.abs(x - anchor.x),
      Math.abs(y - anchor.y) * ratio,
      MIN_SIZE,
    );
    x = anchor.x + (x < anchor.x ? -width : width);
    y = anchor.y + (y < anchor.y ? -width : width) / ratio;
  }

  const resized = {
    ...shape,
    start: { ...shape.start },
    end: { ...shape.end },
  };
  resized[handle.x].x = x;
  resized[handle.y].y = y;
  return resized;
}

/**
 * Changes the size of a shape by an offset.
 *
 * - line or arrow — moves the end point
 * - otherwise — moves the bottom right corner and keeps the smallest side
 * - if the ratio is locked — changes both sides in proportion
 */
export function growShape(shape: Shape, dx: number, dy: number): Shape {
  const { start, end } = shape;
  if (isLinear(shape)) {
    return { ...shape, end: { x: end.x + dx, y: end.y + dy } };
  }
  const { x, y, width, height } = getBox(shape);
  const ratio = getLockedRatio(shape, false);
  const growX = ratio === null ? dx : dx + dy * ratio;
  const growY = ratio === null ? dy : dy + dx / ratio;
  const corner = {
    x: x + Math.max(Math.min(width, MIN_SIZE), width + growX),
    y: y + Math.max(Math.min(height, MIN_SIZE), height + growY),
  };
  const handle: Handle = {
    x: start.x <= end.x ? "end" : "start",
    y: start.y <= end.y ? "end" : "start",
  };
  return resizeShape(shape, handle, corner, false);
}

/** Returns the start and the end of a new shape with the default size around a point. */
export function getDefaultCorners(
  type: DrawnType,
  center: Point,
  zoom: number,
) {
  const width = DEFAULT_SIZE.width / zoom;
  const height =
    type === "line" || type === "arrow" ? 0 : DEFAULT_SIZE.height / zoom;
  return getCorners({
    x: center.x - width / 2,
    y: center.y - height / 2,
    width,
    height,
  });
}

/**
 * Moves a shape between the layers.
 *
 * - finds the layer of the shape, counted from the bottom
 * - shifts it by the offset and keeps it between the bottom and the top layer
 * - returns the shapes in the new order
 */
export function moveLayer(shapes: Shape[], id: number, offset: number) {
  const index = shapes.findIndex((shape) => shape.id === id);
  const target = Math.min(shapes.length - 1, Math.max(0, index + offset));
  const reordered = shapes.filter((shape) => shape.id !== id);
  reordered.splice(target, 0, shapes[index]);
  return reordered;
}

/**
 * Measures a text at a font size.
 *
 * - measures each line with the font of the canvas
 * - returns the width of the longest line and the total height
 */
export function measureText(text: string, fontSize: number): Size {
  const context = document.createElement("canvas").getContext("2d")!;
  context.font = getCanvasFont(fontSize);
  const lines = text.split("\n");
  return {
    width: Math.max(...lines.map((line) => context.measureText(line).width)),
    height: lines.length * fontSize * LINE_HEIGHT,
  };
}

/** Replaces the text of a shape and keeps its top left corner, font size and color. */
export function replaceText(
  shape: Shape & { type: "text" },
  text: string,
): Shape {
  const { x, y } = getBox(shape);
  const size = measureText(text, getFontSize(shape));
  return { ...shape, text, ...getCorners({ x, y, ...size }) };
}

/**
 * Converts a freehand stroke to the geometry of a shape.
 *
 * - finds the bounding box of the points
 * - converts the points to fractions of the box sides
 */
export function getStrokeGeometry(points: Point[]) {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const start = { x: Math.min(...xs), y: Math.min(...ys) };
  const end = { x: Math.max(...xs), y: Math.max(...ys) };
  const width = end.x - start.x || 1;
  const height = end.y - start.y || 1;
  return {
    start,
    end,
    points: points.map(({ x, y }) => ({
      x: (x - start.x) / width,
      y: (y - start.y) / height,
    })),
  };
}

/**
 * Builds the smooth SVG path of a freehand stroke.
 *
 * - converts the points from fractions of the box sides to scene coordinates
 * - connects the midpoints of adjacent points with quadratic curves
 * - ends the path at the last point
 */
export function getStrokePath({ start, end }: Shape, fractions: Point[]) {
  const points = fractions.map(({ x, y }) => ({
    x: start.x + x * (end.x - start.x),
    y: start.y + y * (end.y - start.y),
  }));
  const curves = points.slice(1).map((point, index) => {
    const previous = points[index];
    const middle = {
      x: (previous.x + point.x) / 2,
      y: (previous.y + point.y) / 2,
    };
    return `Q ${previous.x} ${previous.y} ${middle.x} ${middle.y}`;
  });
  const last = points[points.length - 1];
  return `M ${points[0].x} ${points[0].y} ${curves.join(" ")} L ${last.x} ${last.y}`;
}

/**
 * Builds the SVG path of an arrow.
 *
 * - draws a line from the start to the end
 * - draws two arrowhead lines from the end
 */
export function getArrowPath({ start, end }: Shape, strokeWidth: number) {
  const length = ARROWHEAD_RATIO * strokeWidth;
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const [left, right] = [-ARROWHEAD_ANGLE, ARROWHEAD_ANGLE].map((offset) => {
    const x = end.x - length * Math.cos(angle + offset);
    const y = end.y - length * Math.sin(angle + offset);
    return `${x} ${y}`;
  });
  return `M ${start.x} ${start.y} L ${end.x} ${end.y} M ${left} L ${end.x} ${end.y} L ${right}`;
}
