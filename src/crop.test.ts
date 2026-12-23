/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { describe, expect, test } from "bun:test";
import {
  clampPoint,
  cropImage,
  getFrame,
  getUncropped,
  growFrame,
  isFrameMovable,
  moveFrame,
} from "@/crop";
import { getBox, type ImageShape, type Shape } from "@/shapes";

/** Image that is shown at half of its size. */
const image: ImageShape = {
  id: 1,
  type: "image",
  color: "#000000",
  url: "",
  source: { width: 400, height: 200 },
  crop: { x: 0, y: 0, width: 400, height: 200 },
  start: { x: 100, y: 100 },
  end: { x: 300, y: 200 },
};

const frame: Shape = {
  id: 0,
  type: "rectangle",
  color: "#000000",
  strokeWidth: 4,
  start: { x: 150, y: 120 },
  end: { x: 250, y: 180 },
};

describe("cropImage", () => {
  test("converts the frame to pixels of the source and keeps its place", () => {
    const cropped = cropImage(image, frame);
    expect(cropped.crop).toEqual({ x: 100, y: 40, width: 200, height: 120 });
    expect(getBox(cropped)).toEqual(getBox(frame));
  });

  test("crops a cropped image again", () => {
    const cropped = cropImage(cropImage(image, frame), {
      ...frame,
      start: { x: 100, y: 100 },
      end: { x: 200, y: 150 },
    });
    expect(cropped.crop).toEqual({ x: 0, y: 0, width: 200, height: 100 });
  });

  test("keeps at least one pixel at the edge of the image", () => {
    const { crop } = cropImage(image, {
      ...frame,
      start: { x: 300, y: 200 },
      end: { x: 300, y: 200 },
    });
    expect(crop).toEqual({ x: 399, y: 199, width: 1, height: 1 });
  });
});

describe("getUncropped", () => {
  test("restores the whole image", () => {
    expect(getUncropped(cropImage(image, frame))).toEqual(image);
  });
});

describe("clampPoint", () => {
  test("moves a point to the nearest point of a box", () => {
    expect(clampPoint({ x: 0, y: 150 }, getBox(image))).toEqual({
      x: 100,
      y: 150,
    });
  });
});

describe("crop frame", () => {
  test("stays inside the image", () => {
    expect(getBox(moveFrame(image, frame, 500, -500))).toEqual({
      x: 200,
      y: 100,
      width: 100,
      height: 60,
    });
  });

  test("is not movable if it covers the whole image", () => {
    const { start, end } = image;
    expect(isFrameMovable(image, { ...frame, start, end }, 1)).toBe(false);
    expect(isFrameMovable(image, frame, 1)).toBe(true);
  });
});

describe("growFrame", () => {
  test("keeps the frame inside the image", () => {
    const whole = getFrame(image);
    expect(growFrame(image, whole, 500, 500)).toEqual(whole);
    const { width, height } = getBox(growFrame(image, whole, -30, -10));
    const box = getBox(whole);
    expect(width).toBeCloseTo(box.width - 30);
    expect(height).toBeCloseTo(box.height - 10);
  });
});
