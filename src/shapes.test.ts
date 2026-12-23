/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { describe, expect, test } from "bun:test";
import {
  getBounds,
  getBox,
  getFontSize,
  getStrokeGeometry,
  getStrokePath,
  growShape,
  type ImageShape,
  isTooSmall,
  moveLayer,
  moveShape,
  placeShape,
  resizeShape,
  type Shape,
} from "@/shapes";

const rectangle: Shape = {
  id: 1,
  type: "rectangle",
  color: "#000000",
  strokeWidth: 4,
  start: { x: 10, y: 20 },
  end: { x: 110, y: 70 },
};

const image: ImageShape = {
  id: 2,
  type: "image",
  color: "#000000",
  url: "",
  source: { width: 400, height: 200 },
  crop: { x: 0, y: 0, width: 400, height: 200 },
  start: { x: 0, y: 0 },
  end: { x: 200, y: 100 },
};

describe("getBox", () => {
  test("returns positive sides for a shape drawn to the left and up", () => {
    const { start, end } = rectangle;
    expect(getBox({ ...rectangle, start: end, end: start })).toEqual({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    });
  });
});

describe("growShape", () => {
  test("moves the bottom right corner of a shape drawn to the left and up", () => {
    const { start, end } = rectangle;
    const flipped = { ...rectangle, start: end, end: start };
    expect(getBox(growShape(flipped, 10, -5))).toEqual({
      x: 10,
      y: 20,
      width: 110,
      height: 45,
    });
  });

  test("keeps the ratio of an image in both directions", () => {
    expect(getBox(growShape(image, 20, 0))).toEqual({
      x: 0,
      y: 0,
      width: 220,
      height: 110,
    });
    expect(getBox(growShape(image, 0, -10))).toEqual({
      x: 0,
      y: 0,
      width: 180,
      height: 90,
    });
  });

  test("does not turn a shape inside out", () => {
    const { x, y, width, height } = getBox(growShape(rectangle, -500, -500));
    expect({ x, y }).toEqual({ x: 10, y: 20 });
    expect(Math.min(width, height)).toBeGreaterThan(0);
  });

  test("moves only the end of an arrow", () => {
    const arrow: Shape = { ...rectangle, type: "arrow", strokeWidth: 4 };
    const { start, end } = growShape(arrow, -200, 3);
    expect(start).toEqual({ x: 10, y: 20 });
    expect(end).toEqual({ x: -90, y: 73 });
  });
});

describe("getBounds", () => {
  test("includes the outline of a rectangle and joins the boxes", () => {
    expect(getBounds([rectangle, image])).toEqual({
      x: 0,
      y: 0,
      width: 200,
      height: 100,
    });
    expect(getBounds([rectangle])).toEqual({
      x: 8,
      y: 18,
      width: 104,
      height: 54,
    });
  });
});

describe("moveShape", () => {
  test("moves both points", () => {
    const { start, end } = moveShape(rectangle, 5, -5);
    expect({ start, end }).toEqual({
      start: { x: 15, y: 15 },
      end: { x: 115, y: 65 },
    });
  });
});

describe("resizeShape", () => {
  const end = { x: "end", y: "end" } as const;

  test("moves the handle to the pointer", () => {
    expect(resizeShape(rectangle, end, { x: 50, y: 60 }, false).end).toEqual({
      x: 50,
      y: 60,
    });
  });

  test("makes equal sides if the Shift key is pressed", () => {
    const { width, height } = getBox(
      resizeShape(rectangle, end, { x: 90, y: 40 }, true),
    );
    expect(width).toBe(height);
  });

  test("keeps the ratio of an image and the opposite corner", () => {
    const resized = resizeShape(
      image,
      { x: "start", y: "start" },
      { x: -200, y: 0 },
      false,
    );
    expect(getBox(resized)).toEqual({
      x: -200,
      y: -100,
      width: 400,
      height: 200,
    });
  });
});

describe("isTooSmall", () => {
  test("takes the scale into account", () => {
    const small = { ...rectangle, end: { x: 13, y: 23 } };
    expect(isTooSmall(small, 1)).toBe(true);
    expect(isTooSmall(small, 2)).toBe(false);
  });
});

describe("getFontSize", () => {
  test("follows the height of the text box", () => {
    const text: Shape = {
      id: 3,
      type: "text",
      text: "a\nb",
      color: "#000000",
      start: { x: 0, y: 0 },
      end: { x: 10, y: 60 },
    };
    expect(getFontSize(text)).toBe(24);
  });
});

describe("freehand stroke", () => {
  test("restores the points from the fractions of the box", () => {
    const stroke: Shape = {
      id: 4,
      type: "pen",
      color: "#000000",
      strokeWidth: 4,
      ...getStrokeGeometry([
        { x: 10, y: 10 },
        { x: 30, y: 50 },
      ]),
    };
    expect(getStrokePath(stroke, stroke.points)).toBe(
      "M 10 10 Q 10 10 20 30 L 30 50",
    );
  });
});

describe("moveLayer", () => {
  const shapes = [1, 2, 3, 4].map((id) => ({ ...rectangle, id }));

  /** Returns the ids of the shapes after one of them changes its layer. */
  function getOrder(id: number, offset: number) {
    return moveLayer(shapes, id, offset).map((shape) => shape.id);
  }

  test("moves a shape by one layer", () => {
    expect(getOrder(2, 1)).toEqual([1, 3, 2, 4]);
    expect(getOrder(3, -1)).toEqual([1, 3, 2, 4]);
  });

  test("moves a shape to the top and to the bottom", () => {
    expect(getOrder(2, Infinity)).toEqual([1, 3, 4, 2]);
    expect(getOrder(3, -Infinity)).toEqual([3, 1, 2, 4]);
  });

  test("keeps the order at the top and at the bottom", () => {
    expect(getOrder(4, 1)).toEqual([1, 2, 3, 4]);
    expect(getOrder(1, -1)).toEqual([1, 2, 3, 4]);
  });
});

describe("placeShape", () => {
  const start = { x: 0, y: 5 };
  const end = { x: 40, y: 45 };

  test("changes both points of a rectangle", () => {
    expect(placeShape(rectangle, start, end)).toEqual({
      ...rectangle,
      start,
      end,
    });
  });

  test("moves the whole shape without the end point", () => {
    const flipped = {
      ...rectangle,
      start: rectangle.end,
      end: rectangle.start,
    };
    expect(getBox(placeShape(flipped, start))).toEqual({
      ...start,
      width: 100,
      height: 50,
    });
  });

  test("keeps the size of an image", () => {
    expect(getBox(placeShape(image, start, end))).toEqual({
      ...start,
      width: 200,
      height: 100,
    });
  });
});
