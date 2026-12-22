/**
 * @see https://ui.shadcn.com/docs/components/button
 * @see https://lucide.dev/guide/packages/lucide-react
 * @see https://react.dev/reference/react-dom/flushSync
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import {
  Circle,
  Copy,
  Minus,
  MousePointer2,
  MoveUpRight,
  Pencil,
  Save,
  Share2,
  Square,
  Type,
} from "lucide-react";
import { ActionButton } from "@/ActionButton";
import { COLORS } from "@/colors";
import { Button } from "@/components/ui/button";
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

/** Tells whether the app runs on macOS. */
const IS_MAC = navigator.userAgent.includes("Mac");

/** Label of the modifier key that activates tools and saves the picture. */
const TOOL_MODIFIER = IS_MAC ? "⌃" : "Ctrl+";

/** Label of the modifier key that activates colors. */
const COLOR_MODIFIER = IS_MAC ? "⌥" : "Alt+";

type ToolbarProps = {
  tool: Tool;
  color: string;
  canExport: boolean;
  onToolChange: (tool: Tool) => void;
  onColorChange: (color: string) => void;
  onSave: () => void;
  onCopy: () => Promise<void>;
  onShare: () => Promise<void>;
};

/**
 * Renders the editor toolbar.
 *
 * - shows buttons that save, copy and share the picture
 * - shows a button for each tool and highlights the active one
 * - shows a button for each color and highlights the active one
 * - activates tools and colors and saves the picture with keyboard shortcuts
 */
export function Toolbar({
  tool: activeTool,
  color,
  canExport,
  onToolChange,
  onColorChange,
  onSave,
  onCopy,
  onShare,
}: ToolbarProps) {
  const saveButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    /**
     * Performs the action that matches the pressed shortcut.
     *
     * - Control+S — finishes the text input and presses the save button
     * - reads the position from the digit key
     * - Control — finishes the text input and activates the tool
     * - Alt — activates the color
     */
    function handleKeyDown(event: KeyboardEvent) {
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
          doneCaption="Copied"
          label="Copy the picture"
          Icon={Copy}
          disabled={!canExport}
          action={onCopy}
        />
        <ActionButton
          caption="Share"
          doneCaption="Link copied"
          label="Upload the picture and copy the link"
          Icon={Share2}
          disabled={!canExport}
          action={onShare}
        />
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
      <div role="group" aria-label="Color" className="ml-3 flex gap-1">
        {COLORS.map(({ value, label }, index) => (
          <WithCaption key={value} caption={`${COLOR_MODIFIER}${index + 1}`}>
            <button
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={value === color}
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
