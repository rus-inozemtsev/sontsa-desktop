/**
 * @see https://react.dev/reference/react-dom/components/textarea
 */
import { useState } from "react";
import { LINE_HEIGHT, measureText, type Point } from "@/shapes";
import type { View } from "@/view";

/** Text that is being typed: the id, the position and the font size of its shape, and the initial text. */
export type TextDraft = {
  id: number;
  start: Point;
  fontSize: number;
  text: string;
};

type TextFieldProps = {
  draft: TextDraft;
  view: View;
  color: string;
  onCommit: (text: string) => void;
};

/**
 * Renders the field in which a text of the scene is typed.
 *
 * - shows the text at its place and scale in the scene
 * - puts the cursor at the end of the initial text
 * - on Escape or when the focus is lost — passes the text to the callback
 */
export function TextField({ draft, view, color, onCommit }: TextFieldProps) {
  const [text, setText] = useState(draft.text);
  const { start, fontSize } = draft;

  return (
    <textarea
      autoFocus
      aria-label="Text"
      value={text}
      rows={text.split("\n").length}
      onChange={(event) => setText(event.target.value)}
      onFocus={(event) =>
        event.target.setSelectionRange(text.length, text.length)
      }
      onBlur={() => onCommit(text)}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.blur();
        }
      }}
      className="absolute resize-none font-canvas overflow-hidden whitespace-pre outline-none"
      style={{
        left: view.x + start.x * view.zoom,
        top: view.y + start.y * view.zoom,
        width: (measureText(text, fontSize).width + fontSize) * view.zoom,
        color,
        fontSize: fontSize * view.zoom,
        lineHeight: LINE_HEIGHT,
      }}
    />
  );
}
