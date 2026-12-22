/**
 * @see https://ui.shadcn.com/docs/components/button
 * @see https://lucide.dev/guide/packages/lucide-react
 * @see https://react.dev/reference/react-dom/flushSync
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/mousedown_event
 */
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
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
import { COLORS } from "@/colors";
import { Button } from "@/components/ui/button";
import { IS_MAC } from "@/platform";
import type { ShareApp } from "@/share";
import { ShareButton } from "@/ShareButton";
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

/** Label of the modifier key that activates tools and saves the picture. */
const TOOL_MODIFIER = IS_MAC ? "⌃" : "Ctrl+";

/** Label of the modifier key that activates colors. */
const COLOR_MODIFIER = IS_MAC ? "⌥" : "Alt+";

/** Longest time between two presses of a double press, in milliseconds. */
const DOUBLE_PRESS_INTERVAL = 500;

type ToolbarProps = {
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
 * Renders the editor toolbar.
 *
 * - shows buttons that save, copy and share the picture
 * - shows a button for each tool and highlights the active one
 * - shows a button that crops an image
 * - shows a button for each color and highlights the active one
 * - keeps the focus in the text field when a color is pressed with the mouse
 * - activates tools and colors, crops an image and saves the picture with keyboard shortcuts
 */
export function Toolbar({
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
  const cropButtonRef = useRef<HTMLButtonElement>(null);
  const lastEscapeRef = useRef(-Infinity);

  useEffect(() => {
    /**
     * Performs the action that matches the pressed shortcut.
     *
     * - double Escape — activates the selection tool
     * - Control+S — finishes the text input and presses the save button
     * - reads the position from the digit key
     * - Control — finishes the text input and activates the tool or presses the crop button
     * - Alt — activates the color
     */
    function handleKeyDown(event: KeyboardEvent) {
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
        event.code === "KeyS" &&
        event.ctrlKey &&
        !event.altKey &&
        !event.metaKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        if (!event.repeat) {
          flushSync(() =>
            (document.activeElement as HTMLElement | null)?.blur(),
          );
          saveButtonRef.current?.click();
        }
        return;
      }
      const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
      if (!digit || event.metaKey || event.shiftKey) {
        return;
      }
      const index = Number(digit) - 1;
      if (event.ctrlKey && !event.altKey && TOOLS[index]) {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur();
        onToolChange(TOOLS[index].tool);
      }
      if (event.ctrlKey && !event.altKey && index === TOOLS.length) {
        event.preventDefault();
        flushSync(() => (document.activeElement as HTMLElement | null)?.blur());
        cropButtonRef.current?.click();
      }
      if (event.altKey && !event.ctrlKey && COLORS[index]) {
        event.preventDefault();
        onColorChange(COLORS[index].value);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onToolChange, onColorChange]);

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="flex items-start justify-center gap-1 border-b p-2"
    >
      <div className="mr-3 flex gap-1">
        <WithCaption caption={`${TOOL_MODIFIER}S`}>
          <Button
            ref={saveButtonRef}
            variant="ghost"
            size="icon"
            title="Save as PNG"
            aria-label="Save as PNG"
            disabled={!canExport}
            onClick={onSave}
          >
            <Save />
          </Button>
        </WithCaption>
        <ActionButton
          caption="Copy"
          label="Copy the picture"
          Icon={Copy}
          disabled={!canExport}
          action={{ doneCaption: "Copied", run: onCopy }}
        />
        <ShareButton disabled={!canExport} onShare={onShare} />
      </div>
      {TOOLS.map(({ tool, label, Icon }, index) => (
        <WithCaption key={tool} caption={`${TOOL_MODIFIER}${index + 1}`}>
          <Button
            variant={tool === activeTool ? "default" : "ghost"}
            size="icon"
            title={label}
            aria-label={label}
            aria-pressed={tool === activeTool}
            onClick={() => onToolChange(tool)}
          >
            <Icon />
          </Button>
        </WithCaption>
      ))}
      <WithCaption caption={`${TOOL_MODIFIER}${TOOLS.length + 1}`}>
        <Button
          ref={cropButtonRef}
          variant={isCropping ? "default" : "ghost"}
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
      <div role="group" aria-label="Color" className="ml-3 flex gap-1">
        {COLORS.map(({ value, label }, index) => (
          <WithCaption key={value} caption={`${COLOR_MODIFIER}${index + 1}`}>
            <button
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={value === color}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onColorChange(value)}
              className="size-6 rounded-full border border-foreground/25 ring-ring ring-offset-2 ring-offset-background outline-none focus-visible:ring-2 aria-pressed:ring-2 aria-pressed:ring-foreground"
              style={{ backgroundColor: value }}
            />
          </WithCaption>
        ))}
      </div>
    </div>
  );
}
