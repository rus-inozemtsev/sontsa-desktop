/**
 * @see https://tailwindcss.com/docs/pointer-events
 */
import { Fragment } from "react";
import { Key } from "@/Key";
import { Mark } from "@/Mark";
import { CAPTURE_SHORTCUTS, PASTE_SHORTCUT } from "@/shortcuts";

/** Ways to add an image without the drag and drop and their keyboard shortcuts on the current platform. */
const HINTS = [PASTE_SHORTCUT, ...CAPTURE_SHORTCUTS];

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
      <Mark className="size-16 text-mark" />
      <h1 className="text-xl font-semibold tracking-tight">
        Drop an image here
      </h1>
      <dl className="grid grid-cols-[auto_auto] items-center gap-x-10 gap-y-2 text-sm text-muted">
        {HINTS.map(({ action, keys }) => (
          <Fragment key={action}>
            <dt>{action}</dt>
            <dd className="text-right">
              <Key>{keys}</Key>
            </dd>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}
