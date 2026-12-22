/**
 * @see https://tailwindcss.com/docs/pointer-events
 * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/kbd
 */
import { Fragment } from "react";
import { IS_MAC } from "@/platform";

type Hint = { label: string; keys?: string };

/** Ways to add an image and their keyboard shortcuts on the current platform. */
const HINTS: Hint[] = IS_MAC
  ? [
      { label: "Drop an image here" },
      { label: "Paste an image", keys: "⌘V" },
      { label: "Capture an area", keys: "⌃⌥⌘8" },
      { label: "Capture a window", keys: "⌃⌥⌘9" },
      { label: "Capture the screen", keys: "⌃⌥⌘0" },
    ]
  : [
      { label: "Drop an image here" },
      { label: "Paste an image", keys: "Ctrl+V" },
    ];

/**
 * Renders the hint of an empty canvas.
 *
 * - lists the ways to add an image with their keyboard shortcuts
 * - passes all pointer events to the canvas below
 */
export function EmptyHint() {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center select-none">
      <dl className="grid grid-cols-[auto_auto] gap-x-8 gap-y-3 text-sm text-muted-foreground">
        {HINTS.map(({ label, keys }) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd className="text-right">
              {keys && <kbd className="font-sans tracking-widest">{keys}</kbd>}
            </dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}
