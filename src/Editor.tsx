/**
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://v2.tauri.app/plugin/clipboard/
 * @see https://react.dev/reference/react/useEffect
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Selection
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
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { type CanvasUpdate, toDataUrl } from "@/chat";
import { ChatPanel } from "@/ChatPanel";
import { DEFAULT_COLOR } from "@/colors";
import {
  clampPoint,
  type CropDraft,
  cropImage,
  getFrame,
  getUncropped,
  growFrame,
  moveFrame,
} from "@/crop";
import { CropBar } from "@/CropBar";
import { CropOverlay } from "@/CropOverlay";
import { EmptyHint } from "@/EmptyHint";
import { showError } from "@/error";
import { getPixelScale, loadImage } from "@/image";
import {
  CLAUDE_LIMITS,
  fromPicture,
  getPictureFrame,
  type PictureFrame,
  toPicture,
} from "@/pictureFrame";
import { isCommandHeld } from "@/platform";
import { renderPng } from "@/png";
import { OUTLINE_WIDTH, ShapeFrame } from "@/ShapeFrame";
import { ShapeView } from "@/ShapeView";
import { type ShareApp, uploadPicture } from "@/share";
import { SnapshotPanel } from "@/SnapshotPanel";
import {
  closeScene,
  createScene,
  type LoadedScene,
  loadScene,
  restoreLastScene,
  saveLink,
  saveScene,
  setOpenScene,
  useSnapshots,
} from "@/snapshots";
import { TextField, type TextDraft } from "@/TextField";
import { finishTextInput } from "@/textInput";
import { Toolbar } from "@/Toolbar";
import { Button } from "@/components/ui/button";
import { useHistory } from "@/useHistory";
import { useImageInput } from "@/useImageInput";
import { type ArrowPress, useObjectKeys } from "@/useObjectKeys";
import { useSidebar } from "@/useSidebar";
import type { PointerPosition } from "@/useSnapshotDrag";
import { useView } from "@/useView";
import { DEFAULT_VIEW, fitView, isFitting, toScene, type View } from "@/view";
import {
  END_HANDLE,
  FONT_SIZE,
  getBounds,
  getBox,
  getCorners,
  getDefaultCorners,
  getFontSize,
  getPosition,
  getStrokeGeometry,
  growShape,
  type Handle,
  isTooSmall,
  measureText,
  moveLayer,
  moveShape,
  placeShape,
  type Point,
  replaceText,
  resizeShape,
  type Shape,
  STROKE_WIDTH,
  type Tool,
} from "@/shapes";

/** Directions in which the bracket keys move a shape between the layers. */
const LAYER_DIRECTIONS: Record<string, number> = {
  BracketLeft: -1,
  BracketRight: 1,
};

/** Offsets in the list of the pictures of the keys that open another picture. */
const PICTURE_OFFSETS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 };

/** Distances on the screen by which an arrow key moves or resizes an object, without and with Shift. */
const NUDGE_STEP = { normal: 1, fast: 10 };

/** Distances by which an arrow key moves the canvas, without and with Shift. */
const PAN_STEP = { normal: 50, fast: 250 };

/** Number of the last picture for the chat, its frame and the shapes before the last changes of the chat. */
type ChatMoves = {
  turn: number;
  frame: PictureFrame | null;
  previous: Map<number, Shape>;
  isFinished: boolean;
};

/** Pointer action in progress with the shape as it was at the start. */
type Drag =
  | { type: "move"; shape: Shape; from: Point }
  | { type: "resize"; shape: Shape; handle: Handle; isNew: boolean }
  | { type: "stroke"; shape: Shape; points: Point[] }
  | { type: "crop"; shape: Shape; handle: Handle; previous: Shape }
  | { type: "crop-move"; shape: Shape; from: Point }
  | { type: "pan"; view: View; from: Point };

/**
 * Renders a full-window editor of shapes, texts and images.
 *
 * - opens each received screenshot as a new picture
 * - adds pasted and dropped images as new layers on top
 * - saves the changes of the picture, restores the last picture at the start and opens the saved ones
 * - shows a hint while there are no shapes and no text is being typed
 * - draws a new shape with the active tool
 * - moves, resizes, recolors and deletes the selected shape and changes its layer
 * - selects the whole scene and copies it with the keyboard
 * - selects, moves and resizes shapes and adds new ones with the keyboard
 * - edits an existing text
 * - crops an image
 * - moves and scales the visible part of the scene
 * - undoes and redoes the changes of the shapes
 * - saves, copies and shares the scene as a PNG picture
 * - passes the scene to the chat and lets the chat change the texts and move the shapes
 */
export function Editor() {
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const lastIdRef = useRef(0);
  const chatMovesRef = useRef<ChatMoves>({
    turn: 0,
    frame: null,
    previous: new Map(),
    isFinished: false,
  });
  const chatTurnRef = useRef<number | null>(null);
  const loadingRef = useRef(0);
  const [scene, setScene] = useState(createScene);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const currentRef = useRef<LoadedScene>({ scene, shapes });
  const { snapshots, openId } = useSnapshots();
  const sidebar = useSidebar();
  const [isDragging, setIsDragging] = useState(false);
  const [isNudging, setIsNudging] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  /** Shapes at the moment when the whole scene was selected. */
  const [selectedScene, setSelectedScene] = useState<Shape[] | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(DEFAULT_COLOR);
  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const [cropDraft, setCropDraft] = useState<CropDraft | null>(null);
  const { view, setView, isSpaceHeld, toCanvas, getCenter, showActualSize } =
    useView(canvasRef, () => (shapes.length > 0 ? getBounds(shapes) : null));

  /** Tells whether the pointer selects shapes. */
  const isSelecting = tool === "select" && !cropDraft;

  const selected = isSelecting
    ? shapes.find((shape) => shape.id === selectedId)
    : undefined;

  /** Tells whether the whole scene is selected. Any change of the shapes ends this selection. */
  const isSceneSelected = selectedScene === shapes && !textDraft && !cropDraft;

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

  /** Id of the shape that the keyboard shortcuts change. */
  const editableId = textDraft ? undefined : selected?.id;

  /** Adds a shape on top of the others and selects it. */
  function addShape(shape: Shape) {
    setShapes((current) => [...current, shape]);
    setSelectedId(shape.id);
  }

  /** Changes the shape with an id. */
  function changeShape(id: number, change: (shape: Shape) => Shape) {
    setShapes((current) =>
      current.map((item) => (item.id === id ? change(item) : item)),
    );
  }

  /** Replaces the shape that has the same id. */
  function updateShape(shape: Shape) {
    changeShape(shape.id, () => shape);
  }

  /** Removes a shape and clears the selection. */
  function removeShape(id: number) {
    setShapes((current) => current.filter((shape) => shape.id !== id));
    setSelectedId(null);
  }

  /** Tells whether the canvas has anything that a new picture would replace. */
  const canCreate = shapes.length > 0 || textDraft !== null;

  /** Tells whether a change of the shapes is not finished yet. */
  const isChanging =
    isDragging || isNudging || textDraft !== null || cropDraft !== null;

  useLayoutEffect(() => {
    currentRef.current = { scene, shapes };
  }, [scene, shapes]);

  useEffect(() => setOpenScene(scene), [scene]);

  useEffect(() => {
    if (!isChanging) {
      saveScene(scene, shapes);
    }
  }, [scene, shapes, isChanging]);

  /**
   * Replaces the scene on the canvas.
   *
   * - finishes the text input and saves the previous scene
   * - cancels the crop, the pointer action and the selection
   * - forgets the picture that the chat saw
   * - shows the new scene
   */
  function showScene(next: LoadedScene, nextView: View) {
    if (canvasRef.current?.contains(document.activeElement)) {
      finishTextInput();
    }
    const previous = currentRef.current;
    saveScene(previous.scene, previous.shapes);
    closeScene(previous.scene);
    loadingRef.current++;
    dragRef.current = null;
    setIsDragging(false);
    setIsNudging(false);
    setTextDraft(null);
    setCropDraft(null);
    setSelectedId(null);
    setSelectedScene(null);
    chatTurnRef.current = null;
    chatMovesRef.current = {
      turn: chatMovesRef.current.turn + 1,
      frame: null,
      previous: new Map(),
      isFinished: false,
    };
    lastIdRef.current = Math.max(0, ...next.shapes.map(({ id }) => id));
    setScene(next.scene);
    setShapes(next.shapes);
    setView(nextView);
  }

  /** Returns the view that shows all shapes. */
  function getFullView(content: Shape[]) {
    return content.length > 0
      ? fitView(getBounds(content), canvasRef.current!.getBoundingClientRect())
      : DEFAULT_VIEW;
  }

  /** Starts an empty scene. */
  function startNewScene() {
    showScene({ scene: createScene(), shapes: [] }, DEFAULT_VIEW);
    sidebar.closeOverlay();
  }

  /**
   * Opens a saved picture.
   *
   * - the picture is already open — does nothing
   * - another picture is requested while this one is loading — ignores this one
   * - shows a message if it fails
   */
  async function openSnapshot(id: string) {
    sidebar.closeOverlay();
    const request = ++loadingRef.current;
    if (id === currentRef.current.scene.id) {
      return;
    }
    try {
      const loaded = await loadScene(id);
      if (request === loadingRef.current) {
        showScene(loaded, getFullView(loaded.shapes));
      } else {
        closeScene(loaded.scene);
      }
    } catch (error) {
      await showError(error, "Failed to open the picture");
    }
  }

  /** Clears the canvas if it shows the picture that is being deleted. */
  function handleSnapshotDelete(id: string) {
    if (id === currentRef.current.scene.id) {
      showScene({ scene: createScene(), shapes: [] }, DEFAULT_VIEW);
    }
  }

  const restoreCanvas = useEffectEvent(async () => {
    try {
      const loaded = await restoreLastScene();
      const current = currentRef.current;
      const isUntouched =
        current.scene.id === null && current.shapes.length === 0;
      if (loaded && isUntouched) {
        showScene(loaded, getFullView(loaded.shapes));
      }
    } catch (error) {
      await showError(error, "Failed to restore the last picture");
    }
  });

  useEffect(() => {
    restoreCanvas();
  }, []);

  /**
   * Handles the shortcuts of the saved pictures.
   *
   * - Command or Control with N — starts an empty scene
   * - Command or Control with an arrow key — opens a newer or an older picture, or the newest one if the canvas shows no saved picture
   */
  const handlePictureKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isCommandHeld(event) || event.altKey || event.shiftKey) {
      return;
    }
    if (event.code === "KeyN") {
      event.preventDefault();
      if (canCreate && !event.repeat) {
        startNewScene();
      }
      return;
    }
    const offset = PICTURE_OFFSETS[event.key];
    if (!offset || event.target instanceof HTMLTextAreaElement) {
      return;
    }
    event.preventDefault();
    const index = snapshots.findIndex(({ id }) => id === openId);
    const next = index < 0 ? snapshots[0] : snapshots[index + offset];
    if (next) {
      openSnapshot(next.id);
    }
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handlePictureKeyDown(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /**
   * Tells whether an image can become a layer of the open picture.
   *
   * - the canvas has shapes — it can
   * - the canvas is empty — only a saved picture can, if the canvas has not been saved yet
   */
  function canAddLayer(isSnapshot: boolean) {
    const current = currentRef.current;
    return (
      current.shapes.length > 0 || (isSnapshot && current.scene.id === null)
    );
  }

  /**
   * Adds an image.
   *
   * - waits until the last picture is restored
   * - loads the image to get its size in screen points
   * - new picture or an empty canvas — opens the image as a new picture
   * - otherwise — adds it as a new layer at the given point or in the center of the visible part of the scene
   * - if it does not fit into the canvas — shows the whole image
   */
  async function addImage(
    url: string,
    isNewPicture: boolean,
    { point, scale }: { point?: Point; scale?: number } = {},
  ) {
    await restoreLastScene().catch(() => null);
    const image = await loadImage(url);
    const pixelScale = scale ?? (await getPixelScale(url));
    const source = { width: image.naturalWidth, height: image.naturalHeight };
    const width = source.width / pixelScale;
    const height = source.height / pixelScale;
    const canvas = canvasRef.current!.getBoundingClientRect();
    const isNewScene = isNewPicture || !canAddLayer(scale !== undefined);
    const center = isNewScene
      ? { x: 0, y: 0 }
      : (point ?? toScene(view, getCenter()));
    const box = {
      x: center.x - width / 2,
      y: center.y - height / 2,
      width,
      height,
    };
    const shape: Shape = {
      id: isNewScene ? 1 : ++lastIdRef.current,
      type: "image",
      url,
      source,
      crop: { x: 0, y: 0, ...source },
      color: DEFAULT_COLOR,
      ...getCorners(box),
    };
    if (isNewScene) {
      showScene(
        { scene: createScene(), shapes: [shape] },
        fitView(box, canvas),
      );
      setSelectedId(shape.id);
      return;
    }
    setCropDraft(null);
    addShape(shape);
    if (!isFitting(box, canvas, view.zoom)) {
      setView(fitView(box, canvas));
    }
  }

  useImageInput(addImage);

  /**
   * Adds a saved picture to the open one as a new layer. The saved picture does not change.
   *
   * - takes the focus from the list and finishes the text input
   * - renders the saved picture with its marks to one image
   * - adds the image under the pointer or in the center
   * - shows a message if it fails
   */
  async function addSnapshot(id: string, position?: PointerPosition) {
    const point = position && toScene(view, toCanvas(position));
    finishTextInput();
    sidebar.closeOverlay();
    try {
      const { current } = currentRef;
      const isOpen = id === current.scene.id;
      const source = isOpen ? current : await loadScene(id);
      const frame = getPictureFrame(source.shapes);
      const picture = await renderPng(source.shapes, frame);
      if (!isOpen) {
        closeScene(source.scene);
      }
      const url = URL.createObjectURL(
        new Blob([picture], { type: "image/png" }),
      );
      await addImage(url, false, { point, scale: frame.scale });
    } catch (error) {
      await showError(error, "Failed to add the picture");
    }
  }

  /** Returns the answer of the chat that made the last change, once. */
  function takeChatTurn() {
    const turn = chatTurnRef.current;
    chatTurnRef.current = null;
    return turn;
  }

  useHistory(scene, shapes, isChanging, takeChatTurn, setShapes);

  useEffect(() => {
    if (editableId === undefined) {
      return;
    }
    const id = editableId;

    /**
     * Changes the shape with the pressed shortcut.
     *
     * - Delete or Backspace — removes the shape
     * - Command or Control with a bracket — moves the shape by one layer
     * - the same with Alt — moves the shape to the top or to the bottom
     */
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Backspace" || event.key === "Delete") {
        removeShape(id);
        return;
      }
      const direction = LAYER_DIRECTIONS[event.code];
      if (direction && isCommandHeld(event) && !event.shiftKey) {
        event.preventDefault();
        const offset = event.altKey ? direction * Infinity : direction;
        setShapes((current) => moveLayer(current, id, offset));
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editableId]);

  /**
   * Selects or copies the whole scene with the pressed shortcut.
   *
   * - text input or crop in progress, or selected text on the page — does nothing
   * - Command or Control with A — selects the scene instead of the shape
   * - Command or Control with C — presses the copy button if the scene is selected
   */
  const handleSceneKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      !isCommandHeld(event) ||
      event.altKey ||
      event.shiftKey ||
      textDraft ||
      cropDraft ||
      getSelection()?.type === "Range"
    ) {
      return;
    }
    if (event.code === "KeyA") {
      event.preventDefault();
      setSelectedId(null);
      setSelectedScene(shapes.length > 0 ? shapes : null);
    }
    if (event.code === "KeyC" && isSceneSelected) {
      event.preventDefault();
      copyButtonRef.current?.click();
    }
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleSceneKeyDown(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /** Converts the pointer position to scene coordinates. */
  function getPoint(event: MouseEvent): Point {
    return toScene(view, toCanvas(event));
  }

  /** Starts a pointer action and directs all pointer events to the scene. */
  function startDrag(event: PointerEvent, drag: Drag) {
    event.stopPropagation();
    svgRef.current!.setPointerCapture(event.pointerId);
    dragRef.current = drag;
    setIsDragging(true);
  }

  /**
   * Handles a press on the canvas before its shapes do.
   *
   * - clears the text selection of the page
   * - Space key is held — starts to move the scene
   * - otherwise — ends the selection of the whole scene
   */
  function handlePointerDownCapture(event: PointerEvent) {
    getSelection()?.removeAllRanges();
    if (event.button !== 0) {
      return;
    }
    if (isSpaceHeld) {
      startDrag(event, { type: "pan", view, from: toCanvas(event) });
    } else {
      setSelectedScene(null);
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
    const style = {
      id: ++lastIdRef.current,
      color,
      strokeWidth: STROKE_WIDTH / view.zoom,
    };
    if (tool === "pen") {
      const points = [point];
      const stroke: Shape = {
        ...style,
        type: tool,
        ...getStrokeGeometry(points),
      };
      addShape(stroke);
      startDrag(event, { type: "stroke", shape: stroke, points });
      return;
    }
    const shape: Shape = { ...style, type: tool, start: point, end: point };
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
    if (event.button !== 0 || !isSelecting) {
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
    setIsDragging(false);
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

  /** Clears the selection and opens the text field. */
  function openTextField(draft: TextDraft) {
    setSelectedId(null);
    setTextDraft(draft);
  }

  /** Opens the text field with an existing text and activates its color. */
  function editText(shape: Shape & { type: "text" }) {
    const { x, y } = getBox(shape);
    setColor(shape.color);
    openTextField({
      id: shape.id,
      start: { x, y },
      fontSize: getFontSize(shape),
      text: shape.text,
    });
  }

  /** Opens an empty text field at a point of the scene. */
  function addText(start: Point) {
    openTextField({
      id: ++lastIdRef.current,
      start,
      fontSize: FONT_SIZE / view.zoom,
      text: "",
    });
  }

  /** Opens an empty text field at the clicked point if the text tool is active. */
  function handleClick(event: MouseEvent) {
    if (tool === "text" && !cropDraft && !isSpaceHeld) {
      addText(getPoint(event));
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
  function commitText({ id, start, fontSize }: TextDraft, text: string) {
    if (text.trim()) {
      const shape: Shape = {
        id,
        type: "text",
        text,
        color,
        ...getCorners({ ...start, ...measureText(text, fontSize) }),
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

  /**
   * Selects the next or the previous shape and activates the selection tool.
   *
   * - text or crop in progress — returns false
   * - no more shapes in this direction — clears the selection and returns false
   * - otherwise — selects the shape and returns true
   */
  function handleStep(offset: number) {
    if (textDraft || cropDraft) {
      return false;
    }
    const first = offset > 0 ? -1 : shapes.length;
    const index = selected ? shapes.indexOf(selected) : first;
    const next = shapes[index + offset];
    setSelectedScene(null);
    setSelectedId(next?.id ?? null);
    if (next) {
      setTool("select");
    }
    return next !== undefined;
  }

  /**
   * Handles a press of an arrow key.
   *
   * - pointer action or text input in progress — does nothing
   * - crop in progress — moves or resizes the crop frame
   * - selected shape — moves or resizes it
   * - otherwise — moves the visible part of the scene
   */
  function handleArrow({ direction, isFast, isResizing }: ArrowPress) {
    if (dragRef.current || textDraft) {
      return;
    }
    const speed = isFast ? "fast" : "normal";
    const dx = (direction.x * NUDGE_STEP[speed]) / view.zoom;
    const dy = (direction.y * NUDGE_STEP[speed]) / view.zoom;
    if (cropDraft) {
      const change = isResizing ? growFrame : moveFrame;
      const { image, frame } = cropDraft;
      setCropDraft({ image, frame: change(image, frame, dx, dy) });
    } else if (selected) {
      setIsNudging(true);
      const change = isResizing ? growShape : moveShape;
      changeShape(selected.id, (shape) => change(shape, dx, dy));
    } else if (!isResizing) {
      setView((current) => ({
        ...current,
        x: current.x - direction.x * PAN_STEP[speed],
        y: current.y - direction.y * PAN_STEP[speed],
      }));
    }
  }

  /**
   * Handles a press of the Enter key.
   *
   * - text or crop in progress — does nothing
   * - selected text — edits it
   * - text tool — opens a text field in the center of the canvas
   * - tool that draws a shape by two points — adds a shape in the center of the canvas
   * - activates the selection tool after an object is added
   */
  function handleEnter() {
    if (textDraft || cropDraft) {
      return;
    }
    if (selected?.type === "text") {
      editText(selected);
    }
    if (tool === "select" || tool === "pen") {
      return;
    }
    const center = toScene(view, getCenter());
    if (tool === "text") {
      addText(center);
    } else {
      addShape({
        id: ++lastIdRef.current,
        type: tool,
        color,
        strokeWidth: STROKE_WIDTH / view.zoom,
        ...getDefaultCorners(tool, center, view.zoom),
      });
    }
    setTool("select");
  }

  useObjectKeys({
    onStep: handleStep,
    onArrow: handleArrow,
    onArrowEnd: () => setIsNudging(false),
    onEnter: handleEnter,
  });

  /**
   * Returns the content of the scene for the chat.
   *
   * - no shapes — returns null
   * - renders the picture and remembers its frame
   * - lists the shapes in the pixels of the picture, with their positions before the last changes of the chat
   */
  async function getCanvas(): Promise<CanvasUpdate> {
    if (shapes.length === 0) {
      return null;
    }
    const frame = getPictureFrame(shapes, CLAUDE_LIMITS);
    const picture = await toDataUrl(await renderPng(shapes, frame));
    const { turn, previous } = chatMovesRef.current;
    chatMovesRef.current = {
      turn: turn + 1,
      frame,
      previous,
      isFinished: true,
    };
    const describe = (shape: Shape) => {
      const { start, end } = getPosition(shape);
      return { start: toPicture(frame, start), end: toPicture(frame, end) };
    };
    const objects = shapes.map((shape) => {
      const previousShape = previous.get(shape.id);
      return {
        id: shape.id,
        type: shape.type,
        ...describe(shape),
        text: shape.type === "text" ? shape.text : undefined,
        previous: previousShape && describe(previousShape),
      };
    });
    return { picture, objects };
  }

  /**
   * Returns the shape that the chat wants to change.
   *
   * - if there is no such shape, the chat has not seen this scene or the user is changing the shape — throws an error
   */
  function getShapeForChat(id: number) {
    const shape = shapes.find((item) => item.id === id);
    if (!shape) {
      throw new Error("There is no object with this id");
    }
    if (!chatMovesRef.current.frame) {
      throw new Error("The user has opened another picture");
    }
    const drag = dragRef.current;
    if (
      textDraft?.id === id ||
      cropDraft?.image.id === id ||
      (drag && "shape" in drag && drag.shape.id === id)
    ) {
      throw new Error("The user is changing this object now");
    }
    return shape;
  }

  /** Changes a shape so that all changes of the same answer of the chat are undone together. */
  function changeShapeFromChat(id: number, change: (shape: Shape) => Shape) {
    chatTurnRef.current = chatMovesRef.current.turn;
    changeShape(id, change);
  }

  /** Replaces the text of a shape at the request of the chat. */
  function editTextFromChat(id: number, text: string) {
    if (getShapeForChat(id).type !== "text") {
      throw new Error("This object is not a text");
    }
    changeShapeFromChat(id, (shape) =>
      shape.type === "text" ? replaceText(shape, text) : shape,
    );
  }

  /**
   * Moves a shape at the request of the chat.
   *
   * - converts the points from the pixels of the last picture
   * - if the shape becomes too small — throws an error
   * - remembers the position before the first change after a message
   * - updates the shape
   */
  function moveObjectFromChat(id: number, start: Point, end?: Point) {
    const shape = getShapeForChat(id);
    const moves = chatMovesRef.current;
    const { frame } = moves;
    if (!frame) {
      throw new Error("There is no picture of the canvas");
    }
    const place = (item: Shape) =>
      placeShape(
        item,
        fromPicture(frame, start),
        end && fromPicture(frame, end),
      );
    if (isTooSmall(place(shape), 1)) {
      throw new Error("The object would be too small");
    }
    if (moves.isFinished) {
      moves.previous = new Map();
      moves.isFinished = false;
    }
    if (!moves.previous.has(id)) {
      moves.previous.set(id, shape);
    }
    changeShapeFromChat(id, place);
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
    setSelectedScene(null);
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
   * - remembers the link in the list of the pictures
   */
  async function handleShare(app?: ShareApp) {
    const picture = await renderPng(shapes);
    const link = app ? await app.share(picture) : await uploadPicture(picture);
    if (link && !app) {
      await writeText(link);
    }
    if (link) {
      await saveLink(scene, link);
    }
  }

  let cursor = isSelecting ? "" : "cursor-crosshair";
  if (isSpaceHeld) {
    cursor = "cursor-grab active:cursor-grabbing";
  }

  return (
    <div className="relative flex h-screen">
      <SnapshotPanel
        isWide={sidebar.isWide}
        canCreate={canCreate}
        onToggle={sidebar.toggle}
        onCreate={startNewScene}
        onOpen={openSnapshot}
        onAdd={addSnapshot}
        onDelete={handleSnapshotDelete}
      />
      <main className="@container my-2 mr-2 flex min-w-0 flex-1 flex-col overflow-hidden rounded-panel border bg-panel">
        <Toolbar
          copyButtonRef={copyButtonRef}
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
        <div className="relative flex min-h-0 flex-1">
          <div
            ref={canvasRef}
            className="relative min-w-0 flex-1 overflow-hidden bg-canvas"
            data-canvas
          >
            <svg
              ref={svgRef}
              aria-label="Editor"
              className={`size-full touch-none will-change-transform select-none ${cursor}`}
              onPointerDownCapture={handlePointerDownCapture}
              onPointerDown={handleScenePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={handleClick}
              onDoubleClick={handleDoubleClick}
              onDragStart={(event) => event.preventDefault()}
            >
              <g
                transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}
              >
                {visibleShapes.map((shape) => (
                  <g
                    key={shape.id}
                    className={
                      isSelecting && !isSpaceHeld ? "cursor-move" : undefined
                    }
                    onPointerDown={(event) =>
                      handleShapePointerDown(event, shape)
                    }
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
                {isSceneSelected && (
                  <rect
                    {...getBounds(shapes)}
                    pointerEvents="none"
                    className="fill-blue-500/10 stroke-blue-500"
                    strokeWidth={OUTLINE_WIDTH / view.zoom}
                  />
                )}
                {cropDraft && (
                  <CropOverlay
                    draft={cropDraft}
                    zoom={view.zoom}
                    isSpaceHeld={isSpaceHeld}
                    onFramePointerDown={(event) =>
                      handleFramePointerDown(event, cropDraft.frame)
                    }
                    onHandlePointerDown={(event, handle) =>
                      startCropDrag(event, cropDraft.frame, handle)
                    }
                  />
                )}
              </g>
            </svg>
            {shapes.length === 0 && !textDraft && <EmptyHint />}
            {textDraft && (
              <TextField
                key={textDraft.id}
                draft={textDraft}
                view={view}
                color={color}
                onCommit={(text) => commitText(textDraft, text)}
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
            <div className="absolute bottom-4 left-4 flex gap-2">
              <Button
                variant="outline"
                size="sm"
                title="Show the actual size"
                className="tabular-nums"
                onClick={showActualSize}
              >
                {Math.round(view.zoom * 100)}%
              </Button>
            </div>
          </div>
          <ChatPanel
            shapes={shapes}
            getCanvas={getCanvas}
            actions={{
              editText: editTextFromChat,
              moveObject: moveObjectFromChat,
            }}
          />
        </div>
      </main>
    </div>
  );
}
