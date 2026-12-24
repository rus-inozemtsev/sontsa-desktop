import type { ReactNode } from "react";

/**
 * Renders a toolbar button with a caption.
 *
 * - shows the button
 * - shows the caption below it
 */
export function WithCaption({
  caption,
  children,
}: {
  caption: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-8 flex-col items-center gap-1">
      <div className="flex h-8 items-center">{children}</div>
      <span className="text-xs leading-none whitespace-nowrap text-muted">
        {caption}
      </span>
    </div>
  );
}
