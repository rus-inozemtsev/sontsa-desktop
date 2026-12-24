/**
 * @see https://v2.tauri.app/reference/javascript/api/namespacecore/#convertfilesrc
 * @see https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/img#loading
 * @see https://react.dev/reference/react-dom/createPortal
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ImageIcon, Link, Pin, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Snapshot } from "@/snapshots";
import { type PointerPosition, useSnapshotDrag } from "@/useSnapshotDrag";

type SnapshotItemProps = {
  snapshot: Snapshot;
  isWide: boolean;
  isOpen: boolean;
  isReachable: boolean;
  isBlinking: boolean;
  onFocus: () => void;
  onOpen: () => void;
  onDrop: (position: PointerPosition) => void;
  onBlinkEnd: () => void;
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
 * - shows the thumbnail and highlights the open picture
 * - wide form — shows the time and the buttons next to the thumbnail
 * - shows the marks of a shared and of a pinned picture
 * - can be dragged to the canvas, its thumbnail follows the pointer
 * - blinks after it is added to the canvas
 * - opens the picture, copies its link, pins or deletes it
 */
export function SnapshotItem({
  snapshot,
  isWide,
  isOpen,
  isReachable,
  isBlinking,
  onFocus,
  onOpen,
  onDrop,
  onBlinkEnd,
  onCopyLink,
  onPin,
  onDelete,
}: SnapshotItemProps) {
  const { id, createdAt, link, isPinned, thumbnail } = snapshot;
  const { drag, handlers } = useSnapshotDrag(onDrop);
  const thumbnailUrl =
    thumbnail && `${convertFileSrc(thumbnail.path)}?${thumbnail.version}`;
  const time = new Date(createdAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  const states = [link && "shared", isPinned && "pinned"].filter(Boolean);
  return (
    <li
      {...handlers}
      className={`group rounded-control select-none hover:bg-hover ${isWide ? "p-1.5" : "p-1"} ${isOpen ? "bg-selected" : ""}`}
    >
      <button
        type="button"
        data-snapshot={id}
        tabIndex={isReachable ? 0 : -1}
        aria-label={["Picture", time, ...states].join(", ")}
        aria-current={isOpen}
        title={isWide ? undefined : time}
        onFocus={onFocus}
        onClick={onOpen}
        onAnimationEnd={onBlinkEnd}
        className={`flex w-full items-center justify-center overflow-hidden rounded-md border bg-canvas outline-none focus-visible:ring-3 focus-visible:ring-foreground/30 aspect-16/10 ${isOpen && !isWide ? "border-foreground" : ""} ${isBlinking ? "animate-added" : ""}`}
      >
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt=""
            loading="lazy"
            draggable={false}
            className={`size-full ${isWide ? "object-contain" : "object-cover"}`}
          />
        ) : (
          <ImageIcon className={`text-muted ${isWide ? "size-6" : "size-4"}`} />
        )}
      </button>
      {isWide && (
        <div className="flex h-7 items-center gap-0.5 pt-1 pl-1">
          <span className="mr-auto text-xs text-muted tabular-nums">
            {time}
          </span>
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
      )}
      {drag &&
        createPortal(
          <div
            aria-hidden="true"
            className={`pointer-events-none fixed z-20 flex aspect-16/10 w-40 -translate-1/2 items-center justify-center overflow-hidden rounded-md border bg-canvas shadow-xl ${drag.isOverCanvas ? "border-field opacity-90" : "opacity-50"}`}
            style={{ left: drag.clientX, top: drag.clientY }}
          >
            {thumbnailUrl ? (
              <img
                src={thumbnailUrl}
                alt=""
                className="size-full object-contain"
              />
            ) : (
              <ImageIcon className="size-6 text-muted" />
            )}
          </div>,
          document.body,
        )}
    </li>
  );
}
