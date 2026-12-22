/**
 * @see https://react.dev/reference/react-dom/components#all-svg-components
 * @see https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/fill-rule
 */
import type { PointerEvent } from "react";
import { type CropDraft, getUncropped, isFrameMovable } from "@/crop";
import { ShapeFrame } from "@/ShapeFrame";
import { getBox, type Handle, type Shape } from "@/shapes";

type CropOverlayProps = {
  draft: CropDraft;
  zoom: number;
  isSpaceHeld: boolean;
  onFramePointerDown: (event: PointerEvent) => void;
  onHandlePointerDown: (event: PointerEvent, handle: Handle) => void;
};

/** Returns the SVG path of the bounding box of a shape. */
function getBoxPath(shape: Shape) {
  const { x, y, width, height } = getBox(shape);
  return `M ${x} ${y} h ${width} v ${height} h ${-width} Z`;
}

/**
 * Renders the crop in progress over the image.
 *
 * - darkens the part of the image outside the frame
 * - if the frame has space to move — makes its inside draggable
 * - shows the frame with its handles
 */
export function CropOverlay({
  draft: { image, frame },
  zoom,
  isSpaceHeld,
  onFramePointerDown,
  onHandlePointerDown,
}: CropOverlayProps) {
  return (
    <>
      <path
        d={`${getBoxPath(getUncropped(image))} ${getBoxPath(frame)}`}
        fillRule="evenodd"
        pointerEvents="none"
        className="fill-black/50"
      />
      {isFrameMovable(image, frame, zoom) && (
        <rect
          {...getBox(frame)}
          className={`fill-transparent ${isSpaceHeld ? "" : "cursor-move"}`}
          onPointerDown={onFramePointerDown}
        />
      )}
      <ShapeFrame
        shape={frame}
        zoom={zoom}
        onHandlePointerDown={onHandlePointerDown}
      />
    </>
  );
}
