/**
 * @see https://base-ui.com/react/components/dialog
 * @see https://react.dev/reference/react/useEffectEvent
 */
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
} from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Button } from "@/components/ui/button";

/** State of a dialog and the element that receives the focus after the dialog closes. */
export type DialogState = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
};

type WindowDialogProps = DialogState & {
  title: string;
  isShortcut: (event: KeyboardEvent) => boolean;
  children: ReactNode;
};

/**
 * Renders a dialog in the center of the window.
 *
 * - opens or closes the dialog with a shortcut
 * - ignores the shortcut while another dialog is open
 * - keeps the keyboard events of the open dialog away from the editor
 */
export function WindowDialog({
  title,
  isOpen,
  onOpenChange,
  returnFocusRef,
  isShortcut,
  children,
}: WindowDialogProps) {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isShortcut(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && (isOpen || !document.querySelector("[role=dialog]"))) {
      onOpenChange(!isOpen);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener, { capture: true });
    return () =>
      window.removeEventListener("keydown", listener, { capture: true });
  }, []);

  return (
    <Dialog.Root open={isOpen} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-20 bg-black/50" />
        <Dialog.Popup
          finalFocus={returnFocusRef}
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              event.stopPropagation();
            }
          }}
          className="fixed top-1/2 left-1/2 z-20 flex max-h-11/12 w-11/12 max-w-dialog-wide -translate-x-1/2 -translate-y-1/2 flex-col gap-6 overflow-y-auto rounded-panel border bg-surface p-6 shadow-lg outline-none"
        >
          <div className="flex items-center justify-between gap-4">
            <Dialog.Title className="text-xl font-semibold tracking-tight">
              {title}
            </Dialog.Title>
            <Dialog.Close render={<Button variant="ghost">Close</Button>} />
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
