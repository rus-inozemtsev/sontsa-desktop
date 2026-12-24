/**
 * @see https://tailwindcss.com/docs/pointer-events
 */
import { Fragment } from "react";
import { Key } from "@/Key";
import { Mark } from "@/Mark";
import { CAPTURE_ACTIONS, getGlobalHints, PASTE_SHORTCUT } from "@/shortcuts";
import { useSettings } from "@/settings";

/**
 * Renders the hint of an empty canvas.
 *
 * - shows the mark of the product and invites to drop an image
 * - lists the other ways to add an image with their keyboard shortcuts
 * - passes all pointer events to the canvas below
 */
export function EmptyHint() {
  const { shortcuts } = useSettings();
  const hints = [PASTE_SHORTCUT, ...getGlobalHints(shortcuts, CAPTURE_ACTIONS)];
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-6 pb-12 select-none">
      <Mark className="size-16 text-mark" />
      <h1 className="text-xl font-semibold tracking-tight">
        Drop an image here
      </h1>
      <dl className="grid grid-cols-[auto_auto] items-center gap-x-10 gap-y-2 text-sm text-muted">
        {hints.map(({ action, keys }) => (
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
