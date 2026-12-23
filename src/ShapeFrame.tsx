/**
 * @see https://react.dev/reference/react-dom/components#all-svg-components
 */
import type { PointerEvent } from "react";
import {
  getBox,
  getHandlePoint,
  getHandles,
  type Handle,
  isLinear,
  type Shape,
} from "@/shapes";

/** Radius of the resize handles on the screen. */
const HANDLE_RADIUS = 6;

/** Width of the outline on the screen. */
export const OUTLINE_WIDTH = 1.5;

type ShapeFrameProps = {
  shape: Shape;
  zoom: number;
  onHandlePointerDown: (event: PointerEvent, handle: Handle) => void;
};

/**
 * Renders the outline and the resize handles of a shape.
 *
 * - shows the outline if the shape is defined by a box
 * - shows a circle for each handle
 * - keeps the size on the screen at any scale of the scene
 */
export function ShapeFrame({
  shape,
  zoom,
  onHandlePointerDown,
}: ShapeFrameProps) {
  return (
    <g
      className="fill-white stroke-blue-500"
      strokeWidth={OUTLINE_WIDTH / zoom}
    >
      {!isLinear(shape) && (
        <rect {...getBox(shape)} pointerEvents="none" className="fill-none" />
      )}
      {getHandles(shape).map((handle) => {
        const { x, y } = getHandlePoint(shape, handle);
        return (
          <circle
            key={`${handle.x}-${handle.y}`}
            cx={x}
            cy={y}
            r={HANDLE_RADIUS / zoom}
            className="cursor-pointer"
            onPointerDown={(event) => onHandlePointerDown(event, handle)}
          />
        );
      })}
    </g>
  );
}
