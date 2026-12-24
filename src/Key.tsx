/**
 * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/kbd
 */

/** Renders the name of a key or of a keyboard shortcut. */
export function Key({ children }: { children: string }) {
  return (
    <kbd className="inline-block rounded-md border bg-surface px-1.5 py-0.5 font-sans text-xs font-medium whitespace-nowrap text-foreground">
      {children}
    </kbd>
  );
}
