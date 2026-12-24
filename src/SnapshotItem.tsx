/**
 * @see https://v2.tauri.app/reference/javascript/api/namespacecore/#convertfilesrc
 * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#loading
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import type { ReactNode } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ImageIcon, Link, Pin, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Snapshot } from "@/snapshots";

type SnapshotItemProps = {
  snapshot: Snapshot;
  isOpen: boolean;
  isReachable: boolean;
  onFocus: () => void;
  onOpen: () => void;
  onCopyLink: () => void;
  onPin: () => void;
  onDelete: () => void;
};

type ItemButtonProps = {
  title: string;
  isPressed?: boolean;
  onClick: () => void;
  children: ReactNode;
};

/** Renders a small button of a picture. The keyboard reaches its action through the picture. */
function ItemButton({ title, isPressed, onClick, children }: ItemButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      tabIndex={-1}
      title={title}
      aria-label={title}
      aria-pressed={isPressed}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

/**
 * Renders a picture in the list.
 *
 * - shows the thumbnail and the time, and highlights the open picture
 * - shows the marks of a shared and of a pinned picture
 * - opens the picture, copies its link, pins or deletes it
 */
export function SnapshotItem({
  snapshot,
  isOpen,
  isReachable,
  onFocus,
  onOpen,
  onCopyLink,
  onPin,
  onDelete,
}: SnapshotItemProps) {
  const { id, createdAt, link, isPinned, thumbnail } = snapshot;
  const time = new Date(createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const states = [link && "shared", isPinned && "pinned"].filter(Boolean);
  return (
    <li
      className={`group rounded-control p-1.5 hover:bg-hover ${isOpen ? "bg-selected" : ""}`}
    >
      <button
        type="button"
        data-snapshot={id}
        tabIndex={isReachable ? 0 : -1}
        aria-label={["Picture", time, ...states].join(", ")}
        aria-current={isOpen}
        onFocus={onFocus}
        onClick={onOpen}
        className="flex aspect-16/10 w-full items-center justify-center overflow-hidden rounded-md border bg-canvas outline-none focus-visible:ring-3 focus-visible:ring-foreground/30"
      >
        {thumbnail ? (
          <img
            src={`${convertFileSrc(thumbnail.path)}?${thumbnail.version}`}
            alt=""
            loading="lazy"
            draggable={false}
            className="size-full object-contain"
          />
        ) : (
          <ImageIcon className="size-6 text-muted" />
        )}
      </button>
      <div className="flex h-7 items-center gap-0.5 pt-1 pl-1">
        <span className="mr-auto text-xs text-muted tabular-nums">{time}</span>
        <div className="hidden group-focus-within:flex group-hover:flex">
          <ItemButton title="Delete" onClick={onDelete}>
            <Trash2 />
          </ItemButton>
        </div>
        <div
          className={
            isPinned
              ? "flex"
              : "hidden group-focus-within:flex group-hover:flex"
          }
        >
          <ItemButton
            title={isPinned ? "Unpin" : "Pin: keep without a time limit"}
            isPressed={isPinned}
            onClick={onPin}
          >
            <Pin className={isPinned ? "fill-current" : ""} />
          </ItemButton>
        </div>
        {link && (
          <ItemButton title="Copy the link" onClick={onCopyLink}>
            <Link />
          </ItemButton>
        )}
      </div>
    </li>
  );
}
