/**
 * @see https://react.dev/reference/react/useEffect
 * @see https://v2.tauri.app/plugin/dialog/
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import { useEffect, useState } from "react";
import { message } from "@tauri-apps/plugin-dialog";
import { Check, LoaderCircle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithCaption } from "@/WithCaption";

/** Time during which the button shows the result, in milliseconds. */
const DONE_DURATION = 2000;

type ActionButtonProps = {
  caption: string;
  doneCaption: string;
  label: string;
  Icon: LucideIcon;
  disabled: boolean;
  action: () => Promise<void>;
};

/**
 * Renders a toolbar button that runs an asynchronous action.
 *
 * - runs the action and shows its progress
 * - if the action succeeds — shows the result for a limited time
 * - if the action fails — shows a message with the error
 */
export function ActionButton({
  caption,
  doneCaption,
  label,
  Icon,
  disabled,
  action,
}: ActionButtonProps) {
  const [state, setState] = useState<"idle" | "running" | "done">("idle");

  useEffect(() => {
    if (state !== "done") {
      return;
    }
    const timer = setTimeout(() => setState("idle"), DONE_DURATION);
    return () => clearTimeout(timer);
  }, [state]);

  async function handleClick() {
    setState("running");
    try {
      await action();
      setState("done");
    } catch (error) {
      setState("idle");
      await message(String(error), { kind: "error" });
    }
  }

  return (
    <div className="w-14">
      <WithCaption caption={state === "done" ? doneCaption : caption}>
        <Button
          variant="ghost"
          size="icon"
          title={label}
          aria-label={label}
          disabled={disabled || state === "running"}
          onClick={handleClick}
        >
          {state === "idle" && <Icon />}
          {state === "running" && <LoaderCircle className="animate-spin" />}
          {state === "done" && <Check />}
        </Button>
      </WithCaption>
    </div>
  );
}
