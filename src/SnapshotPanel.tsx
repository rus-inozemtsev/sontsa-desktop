/**
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://v2.tauri.app/plugin/clipboard/
 * @see https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/scrollIntoView
 */
import {
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Check, PanelLeft, Plus, Undo2 } from "lucide-react";
import { AccountMenu } from "@/AccountMenu";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";
import { IS_MAC, isCommandHeld } from "@/platform";
import { NEW_KEYS, PICTURES_KEYS } from "@/shortcuts";
import { groupByDay } from "@/snapshotGroups";
import { SnapshotItem } from "@/SnapshotItem";
import type { PointerPosition } from "@/useSnapshotDrag";
import { WindowHeader } from "@/WindowHeader";
import {
  cleanSnapshots,
  deleteSnapshot,
  purgeSnapshots,
  restoreSnapshot,
  setPinned,
  type Snapshot,
  useSnapshots,
} from "@/snapshots";

/** Time during which a deleted picture can be restored, in milliseconds. */
const RESTORE_DURATION = 10 * 1000;

/** Time during which the panel shows that a link is copied, in milliseconds. */
const COPIED_DURATION = 2 * 1000;

/** Time between two removals of the expired pictures, in milliseconds. */
const CLEAN_INTERVAL = 60 * 60 * 1000;

/** Offsets by which the arrow keys move the focus in the list. */
const STEPS: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  Home: -Infinity,
  End: Infinity,
};

/** Deleted picture and whether the canvas showed it. */
type DeletedSnapshot = { id: string; wasOpen: boolean };

type SnapshotPanelProps = {
  isWide: boolean;
  canCreate: boolean;
  onToggle: () => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onAdd: (id: string, position?: PointerPosition) => void;
  onDelete: (id: string) => void;
};

/**
 * Renders the side panel with the saved pictures and the menu of the profile.
 *
 * - wide form — shows large pictures with their times and buttons
 * - compact form — shows small pictures and the avatar
 * - groups the pictures by day from the newest to the oldest
 * - moves the focus with the arrow keys, opens, pins and deletes the focused picture, adds it to the canvas and copies its link
 * - restores deleted pictures for a limited time and erases them after it
 * - removes the expired pictures at the start and at a regular interval
 * - Command or Control with B — makes the panel wide or compact and moves the focus to the wide list
 * - Escape — returns the focus to the canvas
 */
export function SnapshotPanel({
  isWide,
  canCreate,
  onToggle,
  onCreate,
  onOpen,
  onAdd,
  onDelete,
}: SnapshotPanelProps) {
  const { snapshots, openId } = useSnapshots();
  const listRef = useRef<HTMLDivElement>(null);
  const isFocusRequestedRef = useRef(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<DeletedSnapshot[]>([]);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  /** Picture that the Tab key reaches: the focused one, the open one or the first one. */
  const reachable =
    snapshots.find(({ id }) => id === focusedId) ??
    snapshots.find(({ id }) => id === openId) ??
    snapshots[0];

  /** Returns the button of a picture. */
  function getButton(id: string | undefined) {
    return listRef.current?.querySelector<HTMLElement>(
      `[data-snapshot="${id}"]`,
    );
  }

  const handleGlobalKeyDown = useEffectEvent(
    (event: globalThis.KeyboardEvent) => {
      if (
        event.code !== "KeyB" ||
        !isCommandHeld(event) ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        isFocusRequestedRef.current = !isWide;
        onToggle();
      }
    },
  );

  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) =>
      handleGlobalKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const focusList = useEffectEvent(() => {
    if (isWide && isFocusRequestedRef.current) {
      getButton(reachable?.id)?.focus();
    }
    isFocusRequestedRef.current = false;
  });

  useEffect(() => {
    focusList();
  }, [isWide]);

  const showOpenPicture = useEffectEvent(() =>
    getButton(openId ?? undefined)?.scrollIntoView({ block: "nearest" }),
  );

  useEffect(() => {
    showOpenPicture();
  }, [openId, isWide]);

  useEffect(() => {
    const clean = () =>
      cleanSnapshots().catch((error) =>
        console.error("Failed to remove the expired pictures:", error),
      );
    clean();
    const timer = setInterval(clean, CLEAN_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (deleted.length === 0) {
      return;
    }
    const timer = setTimeout(() => {
      setDeleted([]);
      purgeSnapshots().catch((error) =>
        console.error("Failed to erase the deleted pictures:", error),
      );
    }, RESTORE_DURATION);
    return () => clearTimeout(timer);
  }, [deleted]);

  useEffect(() => {
    if (!isCopied) {
      return;
    }
    const timer = setTimeout(() => setIsCopied(false), COPIED_DURATION);
    return () => clearTimeout(timer);
  }, [isCopied]);

  /** Adds a picture to the canvas and marks it in the list for a short time. */
  function handleAdd(id: string, position?: PointerPosition) {
    setAddedId(id);
    onAdd(id, position);
  }

  /** Copies the link to a shared picture. */
  async function handleCopyLink({ link }: Snapshot) {
    if (!link) {
      return;
    }
    try {
      await writeText(link);
      setIsCopied(true);
    } catch (error) {
      await showError(error, "Failed to copy the link");
    }
  }

  /** Pins or unpins a picture. */
  async function handlePin({ id, isPinned }: Snapshot) {
    try {
      await setPinned(id, !isPinned);
    } catch (error) {
      await showError(error, "Failed to pin the picture");
    }
  }

  /**
   * Deletes a picture.
   *
   * - if it has the focus — moves the focus to the next one
   * - removes it from the canvas and from the list
   * - offers to restore it
   */
  async function handleDelete({ id }: Snapshot) {
    const button = getButton(id);
    if (button && button === document.activeElement) {
      const index = snapshots.findIndex((snapshot) => snapshot.id === id);
      const next = snapshots[index + 1] ?? snapshots[index - 1];
      getButton(next?.id)?.focus();
    }
    onDelete(id);
    try {
      await deleteSnapshot(id);
      setDeleted((current) => [...current, { id, wasOpen: id === openId }]);
    } catch (error) {
      await showError(error, "Failed to delete the picture");
    }
  }

  /** Restores the picture that was deleted last and opens it if the canvas showed it and is empty now. */
  async function handleRestore() {
    const last = deleted[deleted.length - 1];
    if (!last) {
      return;
    }
    setDeleted(deleted.slice(0, -1));
    try {
      await restoreSnapshot(last.id);
      if (last.wasOpen && !canCreate) {
        onOpen(last.id);
      }
    } catch (error) {
      await showError(error, "Failed to restore the picture");
    }
  }

  /**
   * Handles a key pressed in the panel.
   *
   * - Command or Control with Z — restores the last deleted picture
   * - Escape — moves the focus away
   * - arrow keys, Home and End — move the focus in the list
   * - A — adds the focused picture to the canvas
   * - P, L and Delete — change the focused picture
   * - keeps the handled keys away from the canvas
   */
  function handleKeyDown(event: KeyboardEvent) {
    const isCommand = isCommandHeld(event);
    if (isCommand && event.code === "KeyZ" && deleted.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.shiftKey && !event.altKey && !event.repeat) {
        handleRestore();
      }
      return;
    }
    if (event.key === "Escape") {
      event.stopPropagation();
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    const index = snapshots.findIndex(
      ({ id }) => getButton(id) === document.activeElement,
    );
    const snapshot = snapshots[index];
    const isDelete = event.key === "Backspace" || event.key === "Delete";
    if (
      !snapshot ||
      event.altKey ||
      event.shiftKey ||
      (isCommand ? !isDelete : event.metaKey || event.ctrlKey)
    ) {
      return;
    }
    const step = STEPS[event.key];
    if (step) {
      const target = Math.min(snapshots.length - 1, Math.max(0, index + step));
      getButton(snapshots[target].id)?.focus();
    } else if (isDelete) {
      if (!event.repeat) {
        handleDelete(snapshot);
      }
    } else if (event.code === "KeyA") {
      if (!event.repeat) {
        handleAdd(snapshot.id);
      }
    } else if (event.code === "KeyP") {
      handlePin(snapshot);
    } else if (event.code === "KeyL") {
      handleCopyLink(snapshot);
    } else {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  const toggleTitle = isWide ? "Make the panel compact" : "Make the panel wide";

  return (
    <div className={isWide ? "w-58 shrink-0 max-lg:w-22" : "w-22 shrink-0"}>
      <aside
        className={`flex h-full flex-col gap-1 px-2 pb-3 ${isWide ? "w-58 max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-10 max-lg:rounded-r-panel max-lg:border-r max-lg:bg-surface max-lg:shadow-lg" : ""} ${IS_MAC ? "" : "pt-2"}`}
      >
        <WindowHeader hasName={isWide} />
        <section
          aria-label="Recent pictures"
          className="flex min-h-0 flex-1 flex-col gap-1"
          onKeyDown={handleKeyDown}
        >
          <header
            className={`flex shrink-0 items-center px-1 ${isWide ? "gap-2" : ""}`}
          >
            <Button
              variant="ghost"
              size="icon"
              title={`${toggleTitle} ${PICTURES_KEYS}`}
              aria-label={toggleTitle}
              aria-expanded={isWide}
              className="aria-expanded:bg-transparent aria-expanded:hover:bg-hover"
              onClick={onToggle}
            >
              <PanelLeft />
            </Button>
            {isWide && (
              <h2 className="mr-auto truncate font-medium">Pictures</h2>
            )}
            <Button
              variant="ghost"
              size="icon"
              title={`New canvas ${NEW_KEYS}`}
              aria-label="New canvas"
              disabled={!canCreate}
              onClick={onCreate}
            >
              <Plus />
            </Button>
          </header>
          <div
            ref={listRef}
            className={`flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] ${isWide ? "gap-4" : "gap-3 pt-1"}`}
          >
            {snapshots.length === 0 && isWide && (
              <p className="m-auto max-w-48 text-center text-balance text-muted">
                Your pictures are kept here, on this computer only
              </p>
            )}
            {groupByDay(snapshots, new Date()).map(({ title, snapshots }) => (
              <section key={title} aria-label={title}>
                {isWide && (
                  <h3 className="px-2 pt-1 pb-1.5 text-xs text-faint">
                    {title}
                  </h3>
                )}
                <ul className="flex flex-col gap-1">
                  {snapshots.map((snapshot) => (
                    <SnapshotItem
                      key={snapshot.id}
                      snapshot={snapshot}
                      isWide={isWide}
                      isOpen={snapshot.id === openId}
                      isReachable={snapshot === reachable}
                      onFocus={() => setFocusedId(snapshot.id)}
                      isBlinking={snapshot.id === addedId}
                      onOpen={() => onOpen(snapshot.id)}
                      onDrop={(position) => handleAdd(snapshot.id, position)}
                      onBlinkEnd={() => setAddedId(null)}
                      onCopyLink={() => handleCopyLink(snapshot)}
                      onPin={() => handlePin(snapshot)}
                      onDelete={() => handleDelete(snapshot)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <div role="status" className={isWide ? "px-2" : "mx-auto"}>
            {deleted.length > 0 &&
              (isWide ? (
                <div className="flex items-center justify-between">
                  Deleted
                  <Button variant="ghost" size="sm" onClick={handleRestore}>
                    Undo
                  </Button>
                </div>
              ) : (
                <Button
                  variant="outline"
                  size="icon"
                  title="Restore the deleted picture"
                  aria-label="Restore the deleted picture"
                  onClick={handleRestore}
                >
                  <Undo2 />
                </Button>
              ))}
            {isCopied &&
              (isWide ? (
                <p className="py-1.5">Link copied</p>
              ) : (
                <Check aria-label="Link copied" className="my-2 size-4" />
              ))}
          </div>
        </section>
        <AccountMenu isWide={isWide} />
      </aside>
    </div>
  );
}
