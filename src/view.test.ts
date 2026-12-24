/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { describe, expect, test } from "bun:test";
import { fitView, isFitting, toScene, zoomAt } from "@/view";

const canvas = { width: 1048, height: 596 };

describe("zoomAt", () => {
  test("keeps the scene point under the pointer in place", () => {
    const point = { x: 200, y: 100 };
    const view = { x: 40, y: 20, zoom: 1 };
    expect(toScene(zoomAt(view, point, 4), point)).toEqual(
      toScene(view, point),
    );
  });

  test("limits the scale", () => {
    const view = { x: 0, y: 0, zoom: 1 };
    const { zoom } = zoomAt(view, { x: 0, y: 0 }, 1000);
    expect(zoomAt(view, { x: 0, y: 0 }, 2000).zoom).toBe(zoom);
  });
});

describe("fitView", () => {
  test("shows a large box above the controls of the canvas", () => {
    const box = { x: 100, y: 100, width: 2000, height: 1000 };
    const view = fitView(box, canvas);
    expect(view.zoom).toBe(0.5);
    expect(isFitting(box, canvas, view.zoom)).toBe(true);
    expect(toScene(view, { x: 524, y: 274 })).toEqual({ x: 1100, y: 600 });
  });

  test("does not enlarge a small box", () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    expect(fitView(box, canvas).zoom).toBe(1);
  });
});
