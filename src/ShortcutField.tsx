/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 */
import { type KeyboardEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Key } from "@/Key";
import { getShortcutLabel } from "@/shortcuts";

/** Codes of the modifier keys. */
const MODIFIER_CODE = /^(Control|Alt|Shift|Meta)(Left|Right)$/;

type ShortcutFieldProps = {
  action: string;
  shortcut: string;
  onChange: (shortcut: string) => void;
};

/**
 * Renders a global shortcut with a button that changes it.
 *
 * - on a click — waits for a new shortcut
 * - on a key that is not a modifier — passes the shortcut to the callback
 * - on Escape or when the focus is lost — keeps the shortcut
 */
export function ShortcutField({
  action,
  shortcut,
  onChange,
}: ShortcutFieldProps) {
  const [isRecording, setIsRecording] = useState(false);

  /** Reads the pressed keys. */
  function handleKeyDown(event: KeyboardEvent) {
    if (!isRecording) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (MODIFIER_CODE.test(event.code)) {
      return;
    }
    setIsRecording(false);
    if (event.code === "Escape") {
      return;
    }
    const keys = [
      event.ctrlKey && "Control",
      event.altKey && "Alt",
      event.shiftKey && "Shift",
      event.metaKey && "Super",
      event.code,
    ];
    onChange(keys.filter(Boolean).join("+"));
  }

  return (
    <div className="flex items-center gap-3">
      <span className="mr-auto">{action}</span>
      {isRecording ? (
        <span role="status" className="text-brand-text">
          Press the new keys
        </span>
      ) : (
        <Key>{getShortcutLabel(shortcut)}</Key>
      )}
      <Button
        variant="outline"
        size="sm"
        aria-label={`Change the keys: ${action}`}
        onClick={({ currentTarget }) => {
          currentTarget.focus();
          setIsRecording(!isRecording);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => setIsRecording(false)}
      >
        {isRecording ? "Cancel" : "Change"}
      </Button>
    </div>
  );
}
