/**
 * @see https://react.dev/reference/react/useState
 */
import { useState } from "react";
import { Keyboard } from "lucide-react";
import { Key } from "@/Key";
import { useSettings } from "@/settings";
import {
  getGlobalHints,
  GLOBAL_ACTIONS,
  isHelpShortcut,
  SHORTCUT_GROUPS,
} from "@/shortcuts";
import { WindowDialog } from "@/WindowDialog";

/** Renders the button that opens the list of keyboard shortcuts, first the global ones. */
export function ShortcutsDialog() {
  const [isOpen, setIsOpen] = useState(false);
  const { shortcuts } = useSettings();
  const groups = [
    { title: "In any app", hints: getGlobalHints(shortcuts, GLOBAL_ACTIONS) },
    ...SHORTCUT_GROUPS,
  ];
  return (
    <WindowDialog
      title="Keys"
      Icon={Keyboard}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      isShortcut={isHelpShortcut}
    >
      <div className="-mb-8 columns-2 gap-x-8">
        {groups.map(({ title, hints }) => (
          <section key={title} className="break-inside-avoid pb-8">
            <h3 className="pb-2.5 font-semibold">{title}</h3>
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
    </WindowDialog>
  );
}
