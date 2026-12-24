/**
 * @see https://base-ui.com/react/components/dialog
 * @see https://react.dev/reference/react/useEffectEvent
 */
import { type ReactNode, useEffect, useEffectEvent } from "react";
import { Dialog } from "@base-ui/react/dialog";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type WindowDialogProps = {
  title: string;
  Icon: LucideIcon;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  isShortcut: (event: KeyboardEvent) => boolean;
  children: ReactNode;
};

/**
 * Renders a button that opens a dialog in the center of the window.
 *
 * - opens or closes the dialog with the button or with a shortcut
 * - ignores the shortcut while another dialog is open
 * - keeps the keyboard events of the open dialog away from the editor
 */
export function WindowDialog({
  title,
  Icon,
  isOpen,
  onOpenChange,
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
      <Dialog.Trigger
        render={
          <Button
            variant="outline"
            size="icon"
            title={title}
            aria-label={title}
          >
            <Icon />
          </Button>
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-20 bg-black/30" />
        <Dialog.Popup
          onKeyDown={(event) => {
            if (event.key !== "Escape") {
              event.stopPropagation();
            }
          }}
          className="fixed top-1/2 left-1/2 z-20 flex max-h-11/12 w-11/12 max-w-dialog-wide -translate-x-1/2 -translate-y-1/2 flex-col gap-6 overflow-y-auto rounded-panel border bg-background p-6 shadow-lg outline-none"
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
