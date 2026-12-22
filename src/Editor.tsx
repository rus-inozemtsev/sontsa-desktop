/**
 * @see https://v2.tauri.app/develop/calling-frontend/
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://v2.tauri.app/plugin/clipboard/
 * @see https://react.dev/reference/react/useEffect
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
 * @see https://developer.mozilla.org/en-US/docs/Web/API/SVGGraphicsElement/getScreenCTM
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/paste_event
 */
import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { DEFAULT_COLOR } from "@/colors";
import { renderPng } from "@/png";
import { ShapeView } from "@/ShapeView";
import { uploadPicture } from "@/share";
import { Toolbar } from "@/Toolbar";
import {
  END_HANDLE,
  FONT_SIZE,
  getBox,
  getHandlePoint,
  getHandles,
  getStrokeGeometry,
  type Handle,
  isLinear,
  isTooSmall,
  LINE_HEIGHT,
  measureText,
  moveShape,
  placeImage,
  type Point,
  resizeShape,
  type Shape,
  type Size,
  type Tool,
} from "@/shapes";

/** Event that delivers a new screenshot as a data URL. */
const SCREENSHOT_EVENT = "screenshot-captured";

/** Radius of the resize handles. */
const HANDLE_RADIUS = 6;

/** Pointer action in progress with the shape as it was at the start. */
type Drag =
  | { type: "move"; shape: Shape; from: Point }
  | { type: "resize"; shape: Shape; handle: Handle; isNew: boolean }
  | { type: "stroke"; shape: Shape; points: Point[] };

/** Text that is being typed: its position in the scene and in the window. */
type TextDraft = { start: Point; left: number; top: number; scale: number };

/**
 * Renders a full-window editor of shapes, texts and images.
 *
 * - adds received screenshots and pasted images as new layers on top
 * - draws a new shape with the active tool
 * - moves, resizes, recolors and deletes the selected shape
 * - scales the scene to the window size
 * - saves, copies and shares the scene as a PNG picture
 */
export function Editor() {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const lastIdRef = useRef(0);
  const [scene, setScene] = useState<Size | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [text, setText] = useState("");

  const selected = shapes.find((shape) => shape.id === selectedId);

  /** Adds a shape on top of the others and selects it. */
  function addShape(shape: Shape) {
    setShapes((current) => [...current, shape]);
    setSelectedId(shape.id);
  }

  /** Replaces the shape that has the same id. */
  function updateShape(shape: Shape) {
    setShapes((current) =>
      current.map((item) => (item.id === shape.id ? shape : item)),
    );
  }

  /** Removes a shape and clears the selection. */
  function removeShape(id: number) {
    setShapes((current) => current.filter((shape) => shape.id !== id));
    setSelectedId(null);
  }

  /**
   * Adds an image as a new layer.
   *
   * - loads the image to get its size
   * - fits it into the scene
   * - activates the selection tool
   */
  async function addImage(url: string) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { width, height } = svgRef.current!.viewBox.baseVal;
    addShape({
      id: ++lastIdRef.current,
      type: "image",
      url,
      color: DEFAULT_COLOR,
      ...placeImage(
        { width: image.naturalWidth, height: image.naturalHeight },
        { width, height },
      ),
    });
    setTool("select");
  }

  /** Adds an image that is received by an event listener. */
  const handleImage = useEffectEvent(addImage);

  useLayoutEffect(() => {
    const { width, height } = svgRef.current!.getBoundingClientRect();
    setScene({ width, height });
  }, []);

  useEffect(() => {
    const unlisten = listen<string>(SCREENSHOT_EVENT, ({ payload }) =>
      handleImage(payload),
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    function handlePaste(event: ClipboardEvent) {
      const image = Array.from(event.clipboardData?.files ?? []).find((file) =>
        file.type.startsWith("image/"),
      );
      if (image) {
        event.preventDefault();
        handleImage(URL.createObjectURL(image));
      }
    }
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, []);

  useEffect(() => {
    if (selectedId === null || textDraft) {
      return;
    }
    const id = selectedId;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Backspace" || event.key === "Delete") {
        removeShape(id);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId, textDraft]);

  /** Converts the pointer position to scene coordinates. */
  function getPoint(event: MouseEvent): Point {
    const matrix = svgRef.current!.getScreenCTM()!.inverse();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(
      matrix,
    );
    return { x, y };
  }

  /** Starts a pointer action and directs all pointer events to the scene. */
  function startDrag(event: PointerEvent, drag: Drag) {
    event.stopPropagation();
    svgRef.current!.setPointerCapture(event.pointerId);
    dragRef.current = drag;
  }

  /**
   * Handles a press on the scene.
   *
   * - selection tool — clears the selection
   * - pen — adds a freehand stroke and starts to extend it
   * - other drawing tools — add a shape and start to resize it
   */
  function handleScenePointerDown(event: PointerEvent) {
    if (event.button !== 0 || tool === "text") {
      return;
    }
    if (tool === "select") {
      setSelectedId(null);
      return;
    }
    const point = getPoint(event);
    if (tool === "pen") {
      const points = [point];
      const stroke: Shape = {
        id: ++lastIdRef.current,
        type: tool,
        color,
        ...getStrokeGeometry(points),
      };
      addShape(stroke);
      startDrag(event, { type: "stroke", shape: stroke, points });
      return;
    }
    const shape: Shape = {
      id: ++lastIdRef.current,
      type: tool,
      color,
      start: point,
      end: point,
    };
    addShape(shape);
    startDrag(event, {
      type: "resize",
      shape,
      handle: END_HANDLE,
      isNew: true,
    });
  }

  /** Selects the pressed shape and starts to move it. */
  function handleShapePointerDown(event: PointerEvent, shape: Shape) {
    if (event.button !== 0 || tool !== "select") {
      return;
    }
    setSelectedId(shape.id);
    startDrag(event, { type: "move", shape, from: getPoint(event) });
  }

  /** Returns the shape changed by the pointer action in progress. */
  function applyDrag(drag: Drag, event: PointerEvent): Shape {
    const point = getPoint(event);
    if (drag.type === "stroke") {
      drag.points.push(point);
      return { ...drag.shape, ...getStrokeGeometry(drag.points) };
    }
    if (drag.type === "move") {
      const { shape, from } = drag;
      return moveShape(shape, point.x - from.x, point.y - from.y);
    }
    return resizeShape(drag.shape, drag.handle, point, event.shiftKey);
  }

  function handlePointerMove(event: PointerEvent) {
    if (dragRef.current) {
      updateShape(applyDrag(dragRef.current, event));
    }
  }

  /**
   * Finishes the pointer action.
   *
   * - removes a new shape that is too small
   * - after a freehand stroke — clears the selection and keeps the pen active
   * - after another new shape — activates the selection tool
   */
  function handlePointerUp(event: PointerEvent) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.type === "move") {
      return;
    }
    if (drag.type === "resize" && !drag.isNew) {
      return;
    }
    if (isTooSmall(applyDrag(drag, event))) {
      removeShape(drag.shape.id);
    } else if (drag.type === "stroke") {
      setSelectedId(null);
    } else {
      setTool("select");
    }
  }

  /** Opens the text field at the clicked point if the text tool is active. */
  function handleClick(event: MouseEvent) {
    if (tool !== "text") {
      return;
    }
    const canvas = svgRef.current!.parentElement!.getBoundingClientRect();
    setSelectedId(null);
    setText("");
    setTextDraft({
      start: getPoint(event),
      left: event.clientX - canvas.left,
      top: event.clientY - canvas.top,
      scale: svgRef.current!.getScreenCTM()!.a,
    });
  }

  /**
   * Finishes the text input.
   *
   * - adds the text as a new shape if it is not blank
   * - closes the text field
   * - activates the selection tool
   */
  function commitText({ start }: TextDraft) {
    if (text.trim()) {
      const { width, height } = measureText(text);
      addShape({
        id: ++lastIdRef.current,
        type: "text",
        text,
        color,
        start,
        end: { x: start.x + width, y: start.y + height },
      });
    }
    setTextDraft(null);
    setTool("select");
  }

  /** Activates a tool and clears the selection. */
  function handleToolChange(value: Tool) {
    setTool(value);
    setSelectedId(null);
  }

  /** Sets the active color and applies it to the selected shape. */
  function handleColorChange(value: string) {
    setColor(value);
    if (selected) {
      updateShape({ ...selected, color: value });
    }
  }

  /** Renders the scene to a PNG picture and passes it to the save dialog. */
  async function handleSave() {
    await invoke("save_png", await renderPng(shapes));
  }

  /** Renders the scene to a PNG picture and copies it to the clipboard. */
  async function handleCopy() {
    await invoke("copy_png", await renderPng(shapes));
  }

  /** Uploads the scene as a PNG picture and copies the link to the clipboard. */
  async function handleShare() {
    await writeText(await uploadPicture(await renderPng(shapes)));
  }

  return (
    <div className="flex h-screen flex-col">
      <Toolbar
        tool={tool}
        color={color}
        canExport={shapes.length > 0}
        onToolChange={handleToolChange}
        onColorChange={handleColorChange}
        onSave={handleSave}
        onCopy={handleCopy}
        onShare={handleShare}
      />
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={scene ? `0 0 ${scene.width} ${scene.height}` : undefined}
          aria-label="Editor"
          className={`size-full touch-none select-none ${tool === "select" ? "" : "cursor-crosshair"}`}
          onPointerDown={handleScenePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={handleClick}
          onDragStart={(event) => event.preventDefault()}
        >
          {shapes.map((shape) => (
            <g
              key={shape.id}
              className={tool === "select" ? "cursor-move" : undefined}
              onPointerDown={(event) => handleShapePointerDown(event, shape)}
            >
              <ShapeView shape={shape} />
            </g>
          ))}
          {selected && tool === "select" && (
            <g className="fill-white stroke-blue-500" strokeWidth={1.5}>
              {!isLinear(selected) && (
                <rect
                  {...getBox(selected)}
                  pointerEvents="none"
                  className="fill-none"
                />
              )}
              {getHandles(selected).map((handle) => {
                const { x, y } = getHandlePoint(selected, handle);
                return (
                  <circle
                    key={`${handle.x}-${handle.y}`}
                    cx={x}
                    cy={y}
                    r={HANDLE_RADIUS}
                    className="cursor-pointer"
                    onPointerDown={(event) =>
                      startDrag(event, {
                        type: "resize",
                        shape: selected,
                        handle,
                        isNew: false,
                      })
                    }
                  />
                );
              })}
            </g>
          )}
        </svg>
        {textDraft && (
          <textarea
            autoFocus
            aria-label="Text"
            value={text}
            rows={text.split("\n").length}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => commitText(textDraft)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.currentTarget.blur();
              }
            }}
            className="absolute resize-none overflow-hidden whitespace-pre outline-none"
            style={{
              left: textDraft.left,
              top: textDraft.top,
              width: (measureText(text).width + FONT_SIZE) * textDraft.scale,
              color,
              fontSize: FONT_SIZE * textDraft.scale,
              lineHeight: LINE_HEIGHT,
            }}
          />
        )}
      </div>
    </div>
  );
}
