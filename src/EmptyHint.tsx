/**
 * @see https://tailwindcss.com/docs/pointer-events
 * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/kbd
 */
import { Fragment } from "react";
import { Mark } from "@/Mark";
import { IS_MAC } from "@/platform";

type Hint = { label: string; keys: string };

/** Ways to add an image without the drag and drop and their keyboard shortcuts on the current platform. */
const HINTS: Hint[] = IS_MAC
  ? [
      { label: "Paste an image", keys: "⌘V" },
      { label: "Capture an area", keys: "⌃⌥⌘8" },
      { label: "Capture a window", keys: "⌃⌥⌘9" },
      { label: "Capture the screen", keys: "⌃⌥⌘0" },
    ]
  : [{ label: "Paste an image", keys: "Ctrl+V" }];

/**
 * Renders the hint of an empty canvas.
 *
 * - shows the mark of the product and invites to drop an image
 * - lists the other ways to add an image with their keyboard shortcuts
 * - passes all pointer events to the canvas below
 */
export function EmptyHint() {
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-6 pb-12 select-none">
      <Mark className="size-16 text-red-700 dark:text-red-600" />
      <h1 className="text-xl font-semibold tracking-tight">
        Drop an image here
      </h1>
      <dl className="grid grid-cols-[auto_auto] items-center gap-x-10 gap-y-2 text-sm text-muted-foreground">
        {HINTS.map(({ label, keys }) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd className="text-right">
              <kbd className="inline-block rounded-md border bg-background px-2 py-1 font-sans text-xs font-medium tracking-widest text-foreground">
                {keys}
              </kbd>
            </dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}
