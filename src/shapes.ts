/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/measureText
 */

export type Point = { x: number; y: number };

export type Size = { width: number; height: number };

type ShapeBase = { id: number; start: Point; end: Point; color: string };

/** Types of shapes that are defined by the start and the end of a drag. */
export type DrawnType = "arrow" | "line" | "rectangle" | "ellipse";

export type Shape = ShapeBase &
  (
    | { type: DrawnType }
    | { type: "pen"; points: Point[] }
    | { type: "text"; text: string }
    | { type: "image"; url: string }
  );

export type Tool = "select" | "text" | "pen" | DrawnType;

type Edge = "start" | "end";

/** Point of a shape that resizes it: the shape points that provide each coordinate. */
export type Handle = { x: Edge; y: Edge };

/** Font size of a new text. */
export const FONT_SIZE = 24;

/** Line height of a text relative to its font size. */
export const LINE_HEIGHT = 1.25;

/** Width of shape outlines. */
export const STROKE_WIDTH = 4;

/** Smallest side of a shape. */
const MIN_SIZE = 4;

/** Space between a new image and the edges of the scene. */
const IMAGE_MARGIN = 16;

/** Length of the lines that form an arrowhead. */
export const ARROWHEAD_LENGTH = 18;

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
export function getBox({ start, end }: Shape) {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

/** Tells whether both sides of a shape are smaller than the smallest side. */
export function isTooSmall(shape: Shape) {
  const { width, height } = getBox(shape);
  return width < MIN_SIZE && height < MIN_SIZE;
}

/** Moves a shape by an offset. */
export function moveShape(shape: Shape, dx: number, dy: number): Shape {
  return {
    ...shape,
    start: { x: shape.start.x + dx, y: shape.start.y + dy },
    end: { x: shape.end.x + dx, y: shape.end.y + dy },
  };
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
 * Returns the points of a new image in the scene.
 *
 * - scales the image down to fit the scene
 * - places it in the center
 */
export function placeImage(image: Size, scene: Size) {
  const scale = Math.min(
    1,
    (scene.width - 2 * IMAGE_MARGIN) / image.width,
    (scene.height - 2 * IMAGE_MARGIN) / image.height,
  );
  const width = image.width * scale;
  const height = image.height * scale;
  const start = {
    x: (scene.width - width) / 2,
    y: (scene.height - height) / 2,
  };
  return { start, end: { x: start.x + width, y: start.y + height } };
}

/**
 * Measures a text at the font size of a new text.
 *
 * - measures each line with the font of the page
 * - returns the width of the longest line and the total height
 */
export function measureText(text: string): Size {
  const context = document.createElement("canvas").getContext("2d")!;
  context.font = `${FONT_SIZE}px ${getComputedStyle(document.body).fontFamily}`;
  const lines = text.split("\n");
  return {
    width: Math.max(...lines.map((line) => context.measureText(line).width)),
    height: lines.length * FONT_SIZE * LINE_HEIGHT,
  };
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
export function getArrowPath({ start, end }: Shape) {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const [left, right] = [-ARROWHEAD_ANGLE, ARROWHEAD_ANGLE].map((offset) => {
    const x = end.x - ARROWHEAD_LENGTH * Math.cos(angle + offset);
    const y = end.y - ARROWHEAD_LENGTH * Math.sin(angle + offset);
    return `${x} ${y}`;
  });
  return `M ${start.x} ${start.y} L ${end.x} ${end.y} M ${left} L ${end.x} ${end.y} L ${right}`;
}
