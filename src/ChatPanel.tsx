/**
 * @see https://react.dev/reference/react-dom/components/textarea
 * @see https://react.dev/reference/react/useEffect
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLElement/focus
 * @see https://react.dev/reference/react-dom/components/common#handling-focus-events
 * @see https://ui.shadcn.com/docs/components/button
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ArrowUp, LoaderCircle, SquarePen } from "lucide-react";
import type { CanvasActions } from "@/canvasTools";
import type { CanvasUpdate } from "@/chat";
import { ChatAnswer } from "@/ChatAnswer";
import { ChatInstallHint } from "@/ChatInstallHint";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";
import { IS_MAC, isCommandHeld } from "@/platform";
import type { Shape } from "@/shapes";
import { useChat } from "@/useChat";
import { getHistoryAction } from "@/useHistory";

/** Label of the keyboard shortcut that moves the focus to the message. */
const FOCUS_SHORTCUT = IS_MAC ? "⌘J" : "Ctrl+J";

type ChatPanelProps = {
  shapes: Shape[];
  getCanvas: () => Promise<CanvasUpdate>;
  actions: CanvasActions;
};

/**
 * Renders the chat with Claude next to the canvas.
 *
 * - if Claude Code is not installed — renders the hint about it instead
 * - if the user is not signed in — shows a button that starts the sign-in
 * - sends the canvas with a message if it has changed since the last sent picture
 * - sends the message with Enter and shows the answer while it is being written
 * - Command or Control with J — moves the focus to the message, or to the sign-in button
 * - Escape — returns the focus to the canvas
 * - keeps the keyboard events away from the shortcuts of the editor, except for undo and redo
 */
export function ChatPanel({ shapes, getCanvas, actions }: ChatPanelProps) {
  const chat = useChat(actions);
  const panelRef = useRef<HTMLElement>(null);
  const [text, setText] = useState("");
  const [sentShapes, setSentShapes] = useState<Shape[] | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      const panel = panelRef.current;
      if (
        !panel ||
        event.code !== "KeyJ" ||
        !isCommandHeld(event) ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      const control =
        panel.querySelector("textarea") ??
        panel.querySelector<HTMLElement>("button:enabled");
      control?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (chat.access === "unknown") {
    return null;
  }
  if (chat.access === "not-installed") {
    return <ChatInstallHint />;
  }

  /** Tells whether the conversation does not contain the current canvas. */
  const isChanged = chat.messages.length === 0 || shapes !== sentShapes;

  const canSend =
    !chat.isAnswering && !chat.isStopped && !isPreparing && text.trim() !== "";

  /**
   * Sends the message.
   *
   * - clears the input
   * - renders the canvas if it has changed
   * - if the canvas cannot be rendered — restores the text and shows a message
   * - sends the text with the change of the canvas
   */
  async function handleSend() {
    if (!canSend) {
      return;
    }
    setText("");
    let canvas: CanvasUpdate | undefined;
    if (isChanged) {
      setIsPreparing(true);
      try {
        canvas = await getCanvas();
        setSentShapes(shapes);
      } catch (error) {
        setText(text);
        await showError(error, "Failed to send the canvas");
        return;
      } finally {
        setIsPreparing(false);
      }
    }
    chat.send(text.trim(), canvas);
  }

  /** Starts a new chat and shows a message if it fails. */
  async function handleReset() {
    try {
      await chat.reset();
    } catch (error) {
      await showError(error, "Failed to start a new chat");
    }
  }

  /** Sends the message with Enter and adds a line with Shift+Enter. */
  function handleInputKeyDown(event: KeyboardEvent) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      handleSend();
    }
  }

  const error = chat.error && (
    <p role="alert" className="text-destructive">
      {chat.error}
    </p>
  );

  return (
    <aside
      ref={panelRef}
      aria-label="Chat"
      className="flex w-80 shrink-0 flex-col border-l text-sm"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          (document.activeElement as HTMLElement | null)?.blur();
        }
        if (!getHistoryAction(event)) {
          event.stopPropagation();
        }
      }}
    >
      <header className="flex items-center justify-between border-b py-1 pr-1 pl-4">
        <h2 className="font-medium">Chat</h2>
        <Button
          variant="ghost"
          size="icon"
          title="New chat"
          aria-label="New chat"
          disabled={chat.messages.length === 0}
          onClick={handleReset}
        >
          <SquarePen />
        </Button>
      </header>
      {chat.access === "ready" ? (
        <>
          <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
            <div className="flex flex-1 flex-col gap-4 p-4">
              {chat.messages.length === 0 && (
                <div className="m-auto flex max-w-56 flex-col gap-1 text-center text-balance">
                  <p className="font-medium">Claude sees the canvas</p>
                  <p className="text-muted-foreground">
                    It can move objects and correct your texts
                  </p>
                </div>
              )}
              {chat.messages.map((message, index) =>
                message.role === "user" ? (
                  <p
                    key={index}
                    className="ml-8 self-end rounded-lg bg-secondary px-3 py-2 wrap-anywhere whitespace-pre-wrap select-text"
                  >
                    {message.text}
                  </p>
                ) : (
                  <ChatAnswer key={index} text={message.text} />
                ),
              )}
              {chat.isAnswering &&
                chat.messages.slice(-1)[0]?.role === "user" && (
                  <LoaderCircle
                    aria-label="Claude is thinking"
                    className="size-4 animate-spin text-muted-foreground"
                  />
                )}
              {chat.isOffline && (
                <p role="status" className="text-muted-foreground">
                  No connection to Claude. The chat needs the internet and keeps
                  trying. The canvas works without it.
                </p>
              )}
              {error}
            </div>
          </div>
          <div className="m-3 flex flex-col gap-2 rounded-lg border p-2 focus-within:border-ring">
            <textarea
              aria-label="Message"
              placeholder="Ask Claude about the canvas"
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={handleInputKeyDown}
              className="field-sizing-content max-h-40 min-h-10 resize-none px-1 outline-none placeholder:text-muted-foreground"
            />
            <div className="flex items-center justify-between">
              <kbd className="px-1 font-sans text-xs text-muted-foreground">
                {FOCUS_SHORTCUT}
              </kbd>
              <Button
                size="icon-sm"
                title="Send"
                aria-label="Send"
                disabled={!canSend}
                onClick={handleSend}
              >
                <ArrowUp />
              </Button>
            </div>
          </div>
        </>
      ) : (
        <div className="m-auto flex max-w-64 flex-col items-center gap-4 p-4 text-center text-balance">
          <p className="text-muted-foreground">
            {chat.access === "signing-in"
              ? "Finish the sign-in in the browser"
              : "Sign in to Claude to discuss your pictures"}
          </p>
          <Button onClick={chat.signIn}>
            {chat.access === "signing-in" ? "Try again" : "Sign in"}
          </Button>
          {error}
        </div>
      )}
    </aside>
  );
}
