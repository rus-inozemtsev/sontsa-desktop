/**
 * @see https://ui.shadcn.com/docs/components/button
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Node/contains
 */
import { useEffect, useEffectEvent, useRef } from "react";
import { Button } from "@/components/ui/button";

type CropBarProps = {
  onReset: () => void;
  onCancel: () => void;
  onApply: () => void;
};

/**
 * Renders the buttons that finish the crop.
 *
 * - "Reset" — selects the whole image
 * - "Cancel" or Escape — keeps the previous crop
 * - "Crop" or Enter — applies the new crop
 * - Enter on a focused button — presses this button
 */
export function CropBar({ onReset, onCancel, onApply }: CropBarProps) {
  const barRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.key === "Enter" &&
      !barRef.current!.contains(event.target as Node)
    ) {
      event.preventDefault();
      onApply();
    }
    if (event.key === "Escape") {
      onCancel();
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  return (
    <div
      ref={barRef}
      role="group"
      aria-label="Crop"
      className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2 rounded-lg border bg-background p-2 shadow-lg"
    >
      <Button variant="ghost" onClick={onReset}>
        Reset
      </Button>
      <Button variant="ghost" onClick={onCancel}>
        Cancel <kbd className="font-sans text-muted-foreground">Esc</kbd>
      </Button>
      <Button onClick={onApply}>
        Crop <kbd className="font-sans opacity-70">Enter</kbd>
      </Button>
    </div>
  );
}
