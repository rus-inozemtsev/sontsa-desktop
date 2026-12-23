/**
 * @see https://react.dev/reference/react/useEffect
 * @see https://react.dev/reference/react-dom/components/common
 * @see https://lucide.dev/guide/packages/lucide-react
 * @see https://base-ui.com/react/components/menu
 */
import { type Ref, useEffect, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { Check, LoaderCircle, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";
import { WithCaption } from "@/WithCaption";

/** Time during which the button shows the result, in milliseconds. */
const DONE_DURATION = 2000;

/** Time after which the menu closes when the pointer leaves it, in milliseconds. */
const MENU_CLOSE_DELAY = 150;

/** Asynchronous action and the caption that shows its result. */
type Action = { doneCaption: string; run: () => Promise<void> };

type ActionButtonProps = {
  ref?: Ref<HTMLButtonElement>;
  caption: string;
  label: string;
  Icon: LucideIcon;
  disabled: boolean;
  action: Action;
  menu?: (Action & { name: string })[];
};

/**
 * Renders a toolbar button that runs an asynchronous action.
 *
 * - runs the action and shows its progress
 * - if the action succeeds — shows the result for a limited time
 * - if the action fails — shows a message with the error
 * - if there is a menu — opens it on hover or with the arrow keys
 */
export function ActionButton({
  ref,
  caption,
  label,
  Icon,
  disabled,
  action,
  menu = [],
}: ActionButtonProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [doneCaption, setDoneCaption] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    if (doneCaption === null) {
      return;
    }
    const timer = setTimeout(() => setDoneCaption(null), DONE_DURATION);
    return () => clearTimeout(timer);
  }, [doneCaption]);

  /** Runs an action and shows its result. */
  async function run(selected: Action) {
    setIsMenuOpen(false);
    setDoneCaption(null);
    setIsRunning(true);
    try {
      await selected.run();
      setDoneCaption(selected.doneCaption);
    } catch (error) {
      await showError(error instanceof Error ? error.message : error);
    } finally {
      setIsRunning(false);
    }
  }

  let icon = <Icon />;
  if (isRunning) {
    icon = <LoaderCircle className="animate-spin" />;
  } else if (doneCaption !== null) {
    icon = <Check />;
  }

  const button = (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      title={menu.length > 0 ? undefined : label}
      aria-label={label}
      disabled={disabled || isRunning}
      onClick={() => run(action)}
    >
      {icon}
    </Button>
  );

  return (
    <div className="w-14">
      <WithCaption caption={doneCaption ?? caption}>
        {menu.length === 0 ? (
          button
        ) : (
          <Menu.Root
            modal={false}
            open={isMenuOpen}
            onOpenChange={(isOpen, { reason }) => {
              if (reason !== "trigger-press") {
                setIsMenuOpen(isOpen);
              }
            }}
          >
            <Menu.Trigger
              openOnHover
              closeDelay={MENU_CLOSE_DELAY}
              disabled={disabled || isRunning}
              render={button}
            />
            <Menu.Portal>
              <Menu.Positioner sideOffset={4} className="z-10">
                <Menu.Popup className="rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg outline-none">
                  {menu.map((item) => (
                    <Menu.Item
                      key={item.name}
                      onClick={() => run(item)}
                      className="cursor-default rounded-md px-3 py-1.5 outline-none select-none data-highlighted:bg-accent"
                    >
                      {item.name}
                    </Menu.Item>
                  ))}
                </Menu.Popup>
              </Menu.Positioner>
            </Menu.Portal>
          </Menu.Root>
        )}
      </WithCaption>
    </div>
  );
}
