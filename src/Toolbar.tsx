/**
 * @see https://ui.shadcn.com/docs/components/button
 * @see https://lucide.dev/guide/packages/lucide-react
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/mousedown_event
 */
import { type Ref, useEffect, useEffectEvent, useRef } from "react";
import {
  Circle,
  Copy,
  Crop,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Save,
  Square,
  Type,
} from "lucide-react";
import { ActionButton } from "@/ActionButton";
import { BLACK, COLORS } from "@/colors";
import { Button } from "@/components/ui/button";
import { IS_MAC, isCommandHeld } from "@/platform";
import type { ShareApp } from "@/share";
import { ShareButton } from "@/ShareButton";
import { SAVE_KEYS } from "@/shortcuts";
import { finishTextInput } from "@/textInput";
import { WithCaption } from "@/WithCaption";
import type { Tool } from "@/shapes";

const TOOLS = [
  { tool: "select", label: "Select", Icon: MousePointer2 },
  { tool: "text", label: "Text", Icon: Type },
  { tool: "pen", label: "Pen", Icon: Pencil },
  { tool: "arrow", label: "Arrow", Icon: MoveUpRight },
  { tool: "line", label: "Line", Icon: Minus },
  { tool: "rectangle", label: "Rectangle", Icon: Square },
  { tool: "ellipse", label: "Ellipse", Icon: Circle },
] as const;

/** Label of the modifier key that activates tools. */
const TOOL_MODIFIER = IS_MAC ? "⌃" : "Ctrl+";

/** Label of the modifier key that activates colors. */
const COLOR_MODIFIER = IS_MAC ? "⌥" : "Alt+";

/** Longest time between two presses of a double press, in milliseconds. */
const DOUBLE_PRESS_INTERVAL = 500;

/** Renders a line between two groups of buttons. */
function Divider() {
  return (
    <div aria-hidden="true" className="h-8 w-px bg-line @max-3xl:hidden" />
  );
}

type ToolbarProps = {
  copyButtonRef: Ref<HTMLButtonElement>;
  tool: Tool;
  color: string;
  canExport: boolean;
  canCrop: boolean;
  isCropping: boolean;
  onToolChange: (tool: Tool) => void;
  onColorChange: (color: string) => void;
  onCrop: () => void;
  onSave: () => void;
  onCopy: () => Promise<void>;
  onShare: (app?: ShareApp) => Promise<void>;
};

/**
 * Renders the header of the main panel.
 *
 * - on macOS — moves the window when its empty part is dragged
 * - shows a button for each tool and highlights the active one unless an image is being cropped
 * - shows a button that crops an image
 * - shows a button for each color and highlights the active one
 * - shows buttons that save, copy and share the picture, without captions if there is little space
 * - keeps the focus in the text field when a color is pressed with the mouse
 * - activates tools and colors, crops an image, saves and shares the picture with keyboard shortcuts
 */
export function Toolbar({
  copyButtonRef,
  tool: activeTool,
  color,
  canExport,
  canCrop,
  isCropping,
  onToolChange,
  onColorChange,
  onCrop,
  onSave,
  onCopy,
  onShare,
}: ToolbarProps) {
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const cropButtonRef = useRef<HTMLButtonElement>(null);
  const lastEscapeRef = useRef(-Infinity);

  /**
   * Performs the action that matches the pressed shortcut.
   *
   * - double Escape — activates the selection tool
   * - Command or Control with Shift+L — finishes the text input and presses the share button
   * - Control+S — finishes the text input and presses the save button
   * - reads the position from the digit key
   * - Control — finishes the text input and activates the tool or presses the crop button
   * - Alt — activates the color
   */
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape") {
      if (event.repeat) {
        return;
      }
      if (event.timeStamp - lastEscapeRef.current < DOUBLE_PRESS_INTERVAL) {
        onToolChange("select");
      }
      lastEscapeRef.current = event.timeStamp;
      return;
    }
    if (
      event.code === "KeyL" &&
      isCommandHeld(event) &&
      event.shiftKey &&
      !event.altKey
    ) {
      event.preventDefault();
      if (!event.repeat) {
        finishTextInput();
        shareButtonRef.current?.click();
      }
      return;
    }
    if (event.metaKey || event.shiftKey || event.ctrlKey === event.altKey) {
      return;
    }
    if (event.ctrlKey && event.code === "KeyS") {
      event.preventDefault();
      if (!event.repeat) {
        finishTextInput();
        saveButtonRef.current?.click();
      }
      return;
    }
    const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
    if (!digit) {
      return;
    }
    const index = Number(digit) - 1;
    if (event.altKey) {
      if (COLORS[index]) {
        event.preventDefault();
        onColorChange(COLORS[index].value);
      }
      return;
    }
    if (index > TOOLS.length) {
      return;
    }
    event.preventDefault();
    finishTextInput();
    if (index === TOOLS.length) {
      cropButtonRef.current?.click();
    } else {
      onToolChange(TOOLS[index].tool);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  /** Tells whether a tool is active: the crop replaces the drawing tools. */
  const isActive = (tool: Tool) => tool === activeTool && !isCropping;

  return (
    <header
      data-tauri-drag-region={IS_MAC || undefined}
      className="flex shrink-0 items-start gap-3 border-b px-3 pt-2 pb-2"
    >
      <div
        data-tauri-drag-region={IS_MAC || undefined}
        role="toolbar"
        aria-label="Drawing tools"
        className="flex min-w-0 items-start gap-3 @max-3xl:flex-wrap @max-3xl:gap-y-2"
      >
        <div role="group" aria-label="Tool" className="flex gap-1">
          {TOOLS.map(({ tool, label, Icon }, index) => (
            <WithCaption key={tool} caption={`${TOOL_MODIFIER}${index + 1}`}>
              <Button
                variant={isActive(tool) ? "active" : "ghost"}
                size="icon"
                title={label}
                aria-label={label}
                aria-pressed={isActive(tool)}
                onClick={() => onToolChange(tool)}
              >
                <Icon />
              </Button>
            </WithCaption>
          ))}
          <WithCaption caption={`${TOOL_MODIFIER}${TOOLS.length + 1}`}>
            <Button
              ref={cropButtonRef}
              variant={isCropping ? "active" : "ghost"}
              size="icon"
              title="Crop the image"
              aria-label="Crop the image"
              aria-pressed={isCropping}
              disabled={!canCrop}
              onClick={onCrop}
            >
              <Crop />
            </Button>
          </WithCaption>
        </div>
        <Divider />
        <div role="group" aria-label="Color" className="flex gap-1">
          {COLORS.map(({ value, label }, index) => (
            <WithCaption key={value} caption={`${COLOR_MODIFIER}${index + 1}`}>
              <button
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={value === color}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onColorChange(value)}
                className={`size-6 rounded-full border border-foreground/25 outline-offset-2 outline-foreground focus-visible:outline-2 aria-pressed:outline-2 ${value === BLACK ? "dark:border-field" : ""}`}
                style={{ backgroundColor: value }}
              />
            </WithCaption>
          ))}
        </div>
      </div>
      <div className="ml-auto flex shrink-0 gap-1">
        <Button
          ref={saveButtonRef}
          variant="ghost"
          size="sm"
          title={`Save as PNG ${SAVE_KEYS}`}
          aria-label="Save as PNG"
          disabled={!canExport}
          onClick={onSave}
        >
          <Save />
          <span className="@max-4xl:hidden">Save</span>
        </Button>
        <ActionButton
          ref={copyButtonRef}
          caption="Copy"
          label="Copy the picture"
          Icon={Copy}
          disabled={!canExport}
          action={{ doneCaption: "Copied", run: onCopy }}
        />
        <ShareButton
          ref={shareButtonRef}
          disabled={!canExport}
          onShare={onShare}
        />
      </div>
    </header>
  );
}
