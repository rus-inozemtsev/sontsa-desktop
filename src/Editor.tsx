/**
 * @see https://v2.tauri.app/develop/calling-frontend/
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://v2.tauri.app/plugin/clipboard/
 * @see https://react.dev/reference/react/useEffect
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/paste_event
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API/File_drag_and_drop
 * @see https://v2.tauri.app/reference/config/#dragdropenabled
 */
import {
  type MouseEvent,
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { DEFAULT_COLOR } from "@/colors";
import {
  clampPoint,
  cropImage,
  getUncropped,
  isFrameMovable,
  moveFrame,
} from "@/crop";
import { CropBar } from "@/CropBar";
import { EmptyHint } from "@/EmptyHint";
import { getPixelScale, renderPng } from "@/png";
import { showError } from "@/error";
import { ShapeFrame } from "@/ShapeFrame";
import { ShapeView } from "@/ShapeView";
import { type ShareApp, uploadPicture } from "@/share";
import { Toolbar } from "@/Toolbar";
import { Button } from "@/components/ui/button";
import { useView } from "@/useView";
import { fitView, isFitting, toScene, type View } from "@/view";
import {
  END_HANDLE,
  FONT_SIZE,
  getBounds,
  getBox,
  getFontSize,
  getStrokeGeometry,
  type Handle,
  type ImageShape,
  isTooSmall,
  LINE_HEIGHT,
  measureText,
  moveShape,
  type Point,
  resizeShape,
  type Shape,
  STROKE_WIDTH,
  type Tool,
} from "@/shapes";

/** Event that delivers a new screenshot as a data URL. */
const SCREENSHOT_EVENT = "screenshot-captured";

/** Pointer action in progress with the shape as it was at the start. */
type Drag =
  | { type: "move"; shape: Shape; from: Point }
  | { type: "resize"; shape: Shape; handle: Handle; isNew: boolean }
  | { type: "stroke"; shape: Shape; points: Point[] }
  | { type: "crop"; shape: Shape; handle: Handle; previous: Shape }
  | { type: "crop-move"; shape: Shape; from: Point }
  | { type: "pan"; view: View; from: Point };

/** Crop in progress: the image before it and the frame that selects the visible part. */
type CropDraft = { image: ImageShape; frame: Shape };

/** Text that is being typed: the id, the position and the font size of its shape. */
type TextDraft = { id: number; start: Point; fontSize: number };

/** Returns the SVG path of the bounding box of a shape. */
function getBoxPath(shape: Shape) {
  const { x, y, width, height } = getBox(shape);
  return `M ${x} ${y} h ${width} v ${height} h ${-width} Z`;
}

/** Returns the frame that selects the visible part of an image. */
function getFrame({ start, end }: ImageShape): Shape {
  return {
    id: 0,
    type: "rectangle",
    color: DEFAULT_COLOR,
    strokeWidth: STROKE_WIDTH,
    start,
    end,
  };
}

/**
 * Renders a full-window editor of shapes, texts and images.
 *
 * - adds received screenshots, pasted and dropped images as new layers on top
 * - shows a hint while there are no shapes and no text is being typed
 * - draws a new shape with the active tool
 * - moves, resizes, recolors and deletes the selected shape
 * - edits an existing text
 * - crops an image
 * - moves and scales the visible part of the scene
 * - saves, copies and shares the scene as a PNG picture
 */
export function Editor() {
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const lastIdRef = useRef(0);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [text, setText] = useState("");
  const [cropDraft, setCropDraft] = useState<CropDraft | null>(null);
  const { view, setView, isSpaceHeld, toCanvas, showActualSize } = useView(
    canvasRef,
    () => (shapes.length > 0 ? getBounds(shapes) : null),
  );

  const selected =
    tool === "select" && !cropDraft
      ? shapes.find((shape) => shape.id === selectedId)
      : undefined;

  /** Shapes without the text that is being edited and with the whole image that is being cropped. */
  const visibleShapes = shapes
    .filter((shape) => shape.id !== textDraft?.id)
    .map((shape) =>
      shape.id === cropDraft?.image.id ? getUncropped(cropDraft.image) : shape,
    );

  /** Image that the crop button affects: the selected one or the top one. */
  const croppable =
    selected?.type === "image"
      ? selected
      : shapes.filter((shape) => shape.type === "image").pop();

  /** Id of the shape that the Delete key removes. */
  const deletableId = textDraft ? undefined : selected?.id;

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
   * - loads the image to get its size in screen points
   * - places it in the center of the visible part of the scene
   * - if it does not fit into the canvas — shows the whole image
   */
  async function addImage(url: string) {
    const image = new Image();
    image.src = url;
    await image.decode();
    const pixelScale = await getPixelScale(url);
    const source = { width: image.naturalWidth, height: image.naturalHeight };
    const width = source.width / pixelScale;
    const height = source.height / pixelScale;
    const canvas = canvasRef.current!.getBoundingClientRect();
    const center = toScene(view, {
      x: canvas.width / 2,
      y: canvas.height / 2,
    });
    const start = { x: center.x - width / 2, y: center.y - height / 2 };
    setCropDraft(null);
    addShape({
      id: ++lastIdRef.current,
      type: "image",
      url,
      source,
      crop: { x: 0, y: 0, ...source },
      color: DEFAULT_COLOR,
      start,
      end: { x: start.x + width, y: start.y + height },
    });
    if (!isFitting({ width, height }, canvas, view.zoom)) {
      setView(fitView({ ...start, width, height }, canvas));
    }
  }

  /** Adds an image that is received by an event listener and shows a message if it fails. */
  const handleImage = useEffectEvent(async (url: string) => {
    try {
      await addImage(url);
    } catch (error) {
      await showError(error, "Failed to add the image");
    }
  });

  /**
   * Adds the images that are pasted or dropped.
   *
   * - selects the image files from the transferred data
   * - prevents the default action if there are images
   * - adds each image as a new layer
   */
  const handleTransfer = useEffectEvent(
    async (event: Event, data: DataTransfer | null) => {
      const images = Array.from(data?.files ?? []).filter((file) =>
        file.type.startsWith("image/"),
      );
      if (images.length > 0) {
        event.preventDefault();
      }
      for (const image of images) {
        await handleImage(URL.createObjectURL(image));
      }
    },
  );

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
      handleTransfer(event, event.clipboardData);
    }
    /** Allows files to be dropped on the window. */
    function handleDragOver(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }
    }
    /** Adds dropped images and prevents the window from opening dropped files. */
    function handleDrop(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        handleTransfer(event, event.dataTransfer);
      }
    }
    window.addEventListener("paste", handlePaste);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("paste", handlePaste);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);

  useEffect(() => {
    if (deletableId === undefined) {
      return;
    }
    const id = deletableId;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Backspace" || event.key === "Delete") {
        removeShape(id);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deletableId]);

  /** Converts the pointer position to scene coordinates. */
  function getPoint(event: MouseEvent): Point {
    return toScene(view, toCanvas(event));
  }

  /** Starts a pointer action and directs all pointer events to the scene. */
  function startDrag(event: PointerEvent, drag: Drag) {
    event.stopPropagation();
    svgRef.current!.setPointerCapture(event.pointerId);
    dragRef.current = drag;
  }

  /** Starts to move the scene if the Space key is held. */
  function handlePointerDownCapture(event: PointerEvent) {
    if (event.button === 0 && isSpaceHeld) {
      startDrag(event, { type: "pan", view, from: toCanvas(event) });
    }
  }

  /** Starts to change the crop frame with a handle. */
  function startCropDrag(event: PointerEvent, frame: Shape, handle: Handle) {
    startDrag(event, {
      type: "crop",
      shape: frame,
      handle,
      previous: cropDraft!.frame,
    });
  }

  /** Starts to move the crop frame. */
  function handleFramePointerDown(event: PointerEvent, frame: Shape) {
    if (event.button === 0) {
      startDrag(event, {
        type: "crop-move",
        shape: frame,
        from: getPoint(event),
      });
    }
  }

  /**
   * Handles a press on the scene.
   *
   * - crop in progress — starts a new crop frame
   * - selection tool — clears the selection
   * - pen — adds a freehand stroke and starts to extend it
   * - other drawing tools — add a shape and start to resize it
   */
  function handleScenePointerDown(event: PointerEvent) {
    if (event.button !== 0) {
      return;
    }
    if (cropDraft) {
      const start = clampPoint(
        getPoint(event),
        getBox(getUncropped(cropDraft.image)),
      );
      const frame = { ...cropDraft.frame, start, end: start };
      startCropDrag(event, frame, END_HANDLE);
      return;
    }
    if (tool === "text") {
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
        strokeWidth: STROKE_WIDTH / view.zoom,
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
      strokeWidth: STROKE_WIDTH / view.zoom,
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
    if (event.button !== 0 || tool !== "select" || cropDraft) {
      return;
    }
    setSelectedId(shape.id);
    startDrag(event, { type: "move", shape, from: getPoint(event) });
  }

  /** Returns the shape changed by the pointer action in progress. */
  function applyDrag(
    drag: Exclude<Drag, { type: "pan" }>,
    event: PointerEvent,
  ): Shape {
    const point = getPoint(event);
    if (drag.type === "crop") {
      const box = getBox(getUncropped(cropDraft!.image));
      return resizeShape(
        drag.shape,
        drag.handle,
        clampPoint(point, box),
        false,
      );
    }
    if (drag.type === "crop-move") {
      const { shape, from } = drag;
      return moveFrame(
        cropDraft!.image,
        shape,
        point.x - from.x,
        point.y - from.y,
      );
    }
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

  /** Continues the pointer action. */
  function handlePointerMove(event: PointerEvent) {
    const drag = dragRef.current;
    if (!drag) {
      return;
    }
    if (drag.type === "pan") {
      const { x, y } = toCanvas(event);
      setView({
        ...view,
        x: drag.view.x + x - drag.from.x,
        y: drag.view.y + y - drag.from.y,
      });
    } else if (drag.type === "crop" || drag.type === "crop-move") {
      if (cropDraft) {
        setCropDraft({ ...cropDraft, frame: applyDrag(drag, event) });
      }
    } else {
      updateShape(applyDrag(drag, event));
    }
  }

  /**
   * Finishes the pointer action.
   *
   * - removes a new shape that is too small
   * - restores the previous crop frame if the new one is too small
   */
  function handlePointerUp(event: PointerEvent) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (
      !drag ||
      drag.type === "move" ||
      drag.type === "crop-move" ||
      drag.type === "pan"
    ) {
      return;
    }
    if (drag.type === "crop") {
      if (cropDraft && isTooSmall(applyDrag(drag, event), view.zoom)) {
        setCropDraft({ ...cropDraft, frame: drag.previous });
      }
      return;
    }
    if (drag.type === "resize" && !drag.isNew) {
      return;
    }
    if (isTooSmall(applyDrag(drag, event), view.zoom)) {
      removeShape(drag.shape.id);
    }
  }

  /** Clears the selection and opens the text field with the initial text. */
  function openTextField(draft: TextDraft, initialText: string) {
    setSelectedId(null);
    setText(initialText);
    setTextDraft(draft);
  }

  /** Opens the text field with an existing text and activates its color. */
  function editText(shape: Shape & { type: "text" }) {
    const { x, y } = getBox(shape);
    setColor(shape.color);
    openTextField(
      { id: shape.id, start: { x, y }, fontSize: getFontSize(shape) },
      shape.text,
    );
  }

  /** Opens an empty text field at the clicked point if the text tool is active. */
  function handleClick(event: MouseEvent) {
    if (tool === "text" && !cropDraft && !isSpaceHeld) {
      openTextField(
        {
          id: ++lastIdRef.current,
          start: getPoint(event),
          fontSize: FONT_SIZE / view.zoom,
        },
        "",
      );
    }
  }

  /** Edits the clicked text if the text tool is active. */
  function handleShapeClick(event: MouseEvent, shape: Shape) {
    if (
      tool === "text" &&
      shape.type === "text" &&
      !cropDraft &&
      !isSpaceHeld
    ) {
      event.stopPropagation();
      editText(shape);
    }
  }

  /** Edits the selected text. */
  function handleDoubleClick() {
    if (selected?.type === "text") {
      editText(selected);
    }
  }

  /**
   * Finishes the text input.
   *
   * - blank text — removes its shape
   * - existing shape — replaces it
   * - otherwise — adds a new shape
   * - closes the text field
   */
  function commitText({ id, start, fontSize }: TextDraft) {
    if (text.trim()) {
      const { width, height } = measureText(text, fontSize);
      const shape: Shape = {
        id,
        type: "text",
        text,
        color,
        start,
        end: { x: start.x + width, y: start.y + height },
      };
      if (shapes.some((item) => item.id === id)) {
        updateShape(shape);
        setSelectedId(id);
      } else {
        addShape(shape);
      }
    } else {
      removeShape(id);
    }
    setTextDraft(null);
  }

  /** Starts to crop an image or cancels the crop in progress. */
  function handleCrop() {
    setCropDraft(
      cropDraft || !croppable
        ? null
        : { image: croppable, frame: getFrame(croppable) },
    );
  }

  /** Applies the crop frame to the image and selects the image. */
  function applyCrop({ image, frame }: CropDraft) {
    updateShape(cropImage(image, frame));
    setSelectedId(image.id);
    setCropDraft(null);
  }

  /** Activates a tool, clears the selection and cancels the crop. */
  function handleToolChange(value: Tool) {
    setTool(value);
    setCropDraft(null);
    setSelectedId(null);
  }

  /** Sets the active color and applies it to the selected shape. */
  function handleColorChange(value: string) {
    setColor(value);
    if (selected) {
      updateShape({ ...selected, color: value });
    }
  }

  /** Renders the scene to a PNG picture, passes it to the save dialog and shows a message if it fails. */
  async function handleSave() {
    try {
      await invoke("save_png", await renderPng(shapes));
    } catch (error) {
      await showError(error, "Failed to save the picture");
    }
  }

  /** Renders the scene to a PNG picture and copies it to the clipboard. */
  async function handleCopy() {
    await invoke("copy_png", await renderPng(shapes));
  }

  /**
   * Shares the scene as a PNG picture.
   *
   * - app — passes the picture to it
   * - no app — uploads the picture and copies the link to the clipboard
   */
  async function handleShare(app?: ShareApp) {
    const picture = await renderPng(shapes);
    if (app) {
      await app.share(picture);
    } else {
      await writeText(await uploadPicture(picture));
    }
  }

  let cursor = tool === "select" && !cropDraft ? "" : "cursor-crosshair";
  if (isSpaceHeld) {
    cursor = "cursor-grab active:cursor-grabbing";
  }

  return (
    <div className="flex h-screen flex-col">
      <Toolbar
        tool={tool}
        color={color}
        canExport={shapes.length > 0}
        canCrop={croppable !== undefined}
        isCropping={cropDraft !== null}
        onToolChange={handleToolChange}
        onColorChange={handleColorChange}
        onCrop={handleCrop}
        onSave={handleSave}
        onCopy={handleCopy}
        onShare={handleShare}
      />
      <div ref={canvasRef} className="relative min-h-0 flex-1 overflow-hidden">
        <svg
          ref={svgRef}
          aria-label="Editor"
          className={`size-full touch-none select-none ${cursor}`}
          onPointerDownCapture={handlePointerDownCapture}
          onPointerDown={handleScenePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
          onDragStart={(event) => event.preventDefault()}
        >
          <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
            {visibleShapes.map((shape) => (
              <g
                key={shape.id}
                className={
                  tool === "select" && !cropDraft && !isSpaceHeld
                    ? "cursor-move"
                    : undefined
                }
                onPointerDown={(event) => handleShapePointerDown(event, shape)}
                onClick={(event) => handleShapeClick(event, shape)}
              >
                <ShapeView shape={shape} />
              </g>
            ))}
            {selected && (
              <ShapeFrame
                shape={selected}
                zoom={view.zoom}
                onHandlePointerDown={(event, handle) =>
                  startDrag(event, {
                    type: "resize",
                    shape: selected,
                    handle,
                    isNew: false,
                  })
                }
              />
            )}
            {cropDraft && (
              <>
                <path
                  d={`${getBoxPath(getUncropped(cropDraft.image))} ${getBoxPath(cropDraft.frame)}`}
                  fillRule="evenodd"
                  pointerEvents="none"
                  className="fill-black/50"
                />
                {isFrameMovable(
                  cropDraft.image,
                  cropDraft.frame,
                  view.zoom,
                ) && (
                  <rect
                    {...getBox(cropDraft.frame)}
                    className={`fill-transparent ${isSpaceHeld ? "" : "cursor-move"}`}
                    onPointerDown={(event) =>
                      handleFramePointerDown(event, cropDraft.frame)
                    }
                  />
                )}
                <ShapeFrame
                  shape={cropDraft.frame}
                  zoom={view.zoom}
                  onHandlePointerDown={(event, handle) =>
                    startCropDrag(event, cropDraft.frame, handle)
                  }
                />
              </>
            )}
          </g>
        </svg>
        {shapes.length === 0 && !textDraft && <EmptyHint />}
        {textDraft && (
          <textarea
            autoFocus
            aria-label="Text"
            value={text}
            rows={text.split("\n").length}
            onChange={(event) => setText(event.target.value)}
            onFocus={(event) =>
              event.target.setSelectionRange(text.length, text.length)
            }
            onBlur={() => commitText(textDraft)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.currentTarget.blur();
              }
            }}
            className="absolute resize-none overflow-hidden whitespace-pre outline-none"
            style={{
              left: view.x + textDraft.start.x * view.zoom,
              top: view.y + textDraft.start.y * view.zoom,
              width:
                (measureText(text, textDraft.fontSize).width +
                  textDraft.fontSize) *
                view.zoom,
              color,
              fontSize: textDraft.fontSize * view.zoom,
              lineHeight: LINE_HEIGHT,
            }}
          />
        )}
        {cropDraft && (
          <CropBar
            onReset={() =>
              setCropDraft({
                ...cropDraft,
                frame: getFrame(getUncropped(cropDraft.image)),
              })
            }
            onCancel={() => setCropDraft(null)}
            onApply={() => applyCrop(cropDraft)}
          />
        )}
        <Button
          variant="outline"
          size="sm"
          title="Show the actual size"
          className="absolute bottom-4 left-4 tabular-nums"
          onClick={showActualSize}
        >
          {Math.round(view.zoom * 100)}%
        </Button>
      </div>
    </div>
  );
}
