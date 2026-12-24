/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { describe, expect, test } from "bun:test";
import type { Shape } from "@/shapes";
import {
  fromStored,
  getExtension,
  getMediaType,
  toStored,
} from "@/storedShapes";

const corners = { start: { x: 0, y: 0 }, end: { x: 10, y: 10 } };

const shapes: Shape[] = [
  {
    id: 1,
    type: "image",
    url: "blob:1",
    color: "#000000",
    source: { width: 20, height: 20 },
    crop: { x: 0, y: 0, width: 20, height: 20 },
    ...corners,
  },
  { id: 2, type: "text", text: "Hi", color: "#000000", ...corners },
];

describe("stored shapes", () => {
  test("replace the addresses with the file names and back", () => {
    const stored = toStored(shapes, new Map([["blob:1", "original.png"]]));
    expect(JSON.stringify(stored)).not.toContain("blob:");
    const urls = new Map([["original.png", "blob:2"]]);
    expect(fromStored(JSON.parse(JSON.stringify(stored)), urls)).toEqual([
      { ...shapes[0], url: "blob:2" } as Shape,
      shapes[1],
    ]);
  });

  test("reject an image without a file", () => {
    expect(() => toStored(shapes, new Map())).toThrow();
    const stored = toStored(shapes, new Map([["blob:1", "original.png"]]));
    expect(() => fromStored(stored, new Map())).toThrow();
  });
});

test("keeps the type of an image in the extension of its file", () => {
  expect(getExtension("image/jpeg")).toBe("jpeg");
  expect(getExtension("")).toBe("bin");
  for (const type of ["image/png", "image/svg+xml"]) {
    expect(getMediaType(`original.${getExtension(type)}`)).toBe(type);
  }
});
