/**
 * @see https://base-ui.com/react/components/dialog
 * @see https://react.dev/reference/react/useEffectEvent
 */
import { useEffect, useEffectEvent, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Key } from "@/Key";
import { isHelpShortcut, SHORTCUT_GROUPS } from "@/shortcuts";

/**
 * Renders the button that opens the list of keyboard shortcuts.
 *
 * - opens or closes the list with the button or with a shortcut
 * - keeps the keyboard events of the open list away from the editor
 */
export function ShortcutsDialog() {
  const [isOpen, setIsOpen] = useState(false);

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!isHelpShortcut(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      setIsOpen(!isOpen);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener, { capture: true });
    return () =>
      window.removeEventListener("keydown", listener, { capture: true });
  }, []);

  return (
    <Dialog.Root open={isOpen} onOpenChange={setIsOpen}>
      <Dialog.Trigger
        render={
          <Button variant="outline" size="icon" title="Keys" aria-label="Keys">
            <Keyboard />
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
          className="fixed top-1/2 left-1/2 z-20 flex max-h-11/12 w-11/12 max-w-dialog-wide -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-panel border bg-background p-6 shadow-lg outline-none"
        >
          <div className="flex items-center justify-between gap-4">
            <Dialog.Title className="text-xl font-semibold tracking-tight">
              Keys
            </Dialog.Title>
            <Dialog.Close render={<Button variant="ghost">Close</Button>} />
          </div>
          <div className="columns-2 gap-x-8">
            {SHORTCUT_GROUPS.map(({ title, hints }) => (
              <section key={title} className="break-inside-avoid pb-4">
                <h3 className="pb-1 font-semibold">{title}</h3>
                <dl>
                  {hints.map(({ keys, action }) => (
                    <div
                      key={action}
                      className="flex items-center justify-between gap-3 py-0.5"
                    >
                      <dt className="text-muted">{action}</dt>
                      <dd>
                        <Key>{keys}</Key>
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
