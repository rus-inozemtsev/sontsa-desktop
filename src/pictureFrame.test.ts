/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { expect, test } from "bun:test";
import {
  CLAUDE_LIMITS,
  EXPORT_LIMITS,
  fromPicture,
  getPictureFrame,
  toPicture,
} from "@/pictureFrame";
import type { ImageShape } from "@/shapes";

/** Creates a screenshot of a Retina display with a size in screen points. */
function createScreenshot(width: number, height: number): ImageShape {
  const source = { width: width * 2, height: height * 2 };
  return {
    id: 1,
    type: "image",
    color: "#000000",
    url: "",
    source,
    crop: { x: 0, y: 0, ...source },
    start: { x: -100, y: 50 },
    end: { x: width - 100, y: height + 50 },
  };
}

test("getPictureFrame keeps the full resolution of an exported screenshot", () => {
  expect(getPictureFrame([createScreenshot(1512, 982)])).toEqual({
    bounds: { x: -100, y: 50, width: 1512, height: 982 },
    scale: 2,
  });
});

test("getPictureFrame keeps the full resolution of a long web page", () => {
  expect(getPictureFrame([createScreenshot(1280, 20_000)]).scale).toBe(2);
});

test("getPictureFrame reduces a picture that is too large for a canvas", () => {
  const { bounds, scale } = getPictureFrame([createScreenshot(4000, 40_000)]);
  const pixels = bounds.width * bounds.height * scale ** 2;
  expect(bounds.height * scale).toBeLessThanOrEqual(EXPORT_LIMITS.side);
  expect(pixels).toBeCloseTo(EXPORT_LIMITS.area, 0);
});

test("getPictureFrame keeps every picture within the size that Claude does not resize", () => {
  const sizes = [
    [1512, 982],
    [3840, 2160],
    [2000, 2000],
    [390, 4000],
    [5000, 300],
  ];
  for (const [width, height] of sizes) {
    const { bounds, scale } = getPictureFrame(
      [createScreenshot(width, height)],
      CLAUDE_LIMITS,
    );
    const columns = Math.ceil(Math.round(bounds.width * scale) / 28);
    const rows = Math.ceil(Math.round(bounds.height * scale) / 28);
    expect(Math.max(columns, rows) * 28).toBeLessThanOrEqual(1568);
    expect(columns * rows).toBeLessThanOrEqual(1568);
  }
});

test("fromPicture reverses toPicture", () => {
  const frame = {
    bounds: { x: -100, y: 50, width: 400, height: 300 },
    scale: 2,
  };
  const point = { x: 20, y: 80 };
  expect(toPicture(frame, point)).toEqual({ x: 240, y: 60 });
  expect(fromPicture(frame, toPicture(frame, point))).toEqual(point);
});
