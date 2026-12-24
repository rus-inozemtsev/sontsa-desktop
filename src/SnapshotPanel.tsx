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
import { PanelLeftClose, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";
import { isCommandHeld } from "@/platform";
import { NEW_KEYS, PICTURES_KEYS } from "@/shortcuts";
import { groupByDay } from "@/snapshotGroups";
import { SnapshotItem } from "@/SnapshotItem";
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
  isOpen: boolean;
  canCreate: boolean;
  onToggle: () => void;
  onCreate: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
};

/**
 * Renders the list of the saved pictures.
 *
 * - groups the pictures by day from the newest to the oldest
 * - moves the focus with the arrow keys, opens, pins and deletes the focused picture and copies its link
 * - restores deleted pictures for a limited time and erases them after it
 * - removes the expired pictures at the start and at a regular interval
 * - Command or Control with B — shows or hides the list and moves the focus to it
 * - Escape — returns the focus to the canvas
 */
export function SnapshotPanel({
  isOpen,
  canCreate,
  onToggle,
  onCreate,
  onOpen,
  onDelete,
}: SnapshotPanelProps) {
  const { snapshots, openId } = useSnapshots();
  const listRef = useRef<HTMLDivElement>(null);
  const isFocusRequestedRef = useRef(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<DeletedSnapshot[]>([]);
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
        isFocusRequestedRef.current = !isOpen;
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
    if (isOpen && isFocusRequestedRef.current) {
      getButton(reachable?.id)?.focus();
    }
    isFocusRequestedRef.current = false;
  });

  useEffect(() => {
    focusList();
  }, [isOpen]);

  const showOpenPicture = useEffectEvent(() =>
    getButton(openId ?? undefined)?.scrollIntoView({ block: "nearest" }),
  );

  useEffect(() => {
    showOpenPicture();
  }, [openId, isOpen]);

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

  if (!isOpen) {
    return null;
  }
  return (
    <aside
      aria-label="Recent pictures"
      className="flex w-sidebar shrink-0 flex-col border-r bg-panel max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-10 max-lg:bg-surface max-lg:shadow-lg"
      onKeyDown={handleKeyDown}
    >
      <header className="flex items-center border-b py-1 pr-1 pl-4">
        <h2 className="mr-auto font-medium">Recent pictures</h2>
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
        <Button
          variant="ghost"
          size="icon"
          title={`Hide the list ${PICTURES_KEYS}`}
          aria-label="Hide the list"
          onClick={onToggle}
        >
          <PanelLeftClose />
        </Button>
      </header>
      <div
        ref={listRef}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2"
      >
        {snapshots.length === 0 && (
          <p className="m-auto max-w-48 text-center text-balance text-muted">
            Your pictures are kept here, on this computer only
          </p>
        )}
        {groupByDay(snapshots, new Date()).map(({ title, snapshots }) => (
          <section key={title}>
            <h3 className="px-2 pt-1 pb-1.5 text-xs text-muted">{title}</h3>
            <ul className="flex flex-col gap-1">
              {snapshots.map((snapshot) => (
                <SnapshotItem
                  key={snapshot.id}
                  snapshot={snapshot}
                  isOpen={snapshot.id === openId}
                  isReachable={snapshot === reachable}
                  onFocus={() => setFocusedId(snapshot.id)}
                  onOpen={() => onOpen(snapshot.id)}
                  onCopyLink={() => handleCopyLink(snapshot)}
                  onPin={() => handlePin(snapshot)}
                  onDelete={() => handleDelete(snapshot)}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div role="status">
        {deleted.length > 0 && (
          <div className="flex items-center justify-between border-t py-1 pr-1 pl-4">
            Deleted
            <Button variant="ghost" size="sm" onClick={handleRestore}>
              Undo
            </Button>
          </div>
        )}
        {isCopied && <p className="border-t px-4 py-2.5">Link copied</p>}
      </div>
    </aside>
  );
}
