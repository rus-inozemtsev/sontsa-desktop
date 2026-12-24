/**
 * @see https://www.npmjs.com/package/cn
 */
import type { ReactNode } from "react";
import { cn } from "cn";

/**
 * Renders a toolbar button with a caption.
 *
 * - shows the button
 * - shows the caption below it
 */
export function WithCaption({
  caption,
  className,
  children,
}: {
  caption: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-8 flex-col items-center gap-1", className)}>
      <div className="flex h-8 items-center">{children}</div>
      <span className="text-xs leading-none whitespace-nowrap text-muted-foreground">
        {caption}
      </span>
    </div>
  );
}
