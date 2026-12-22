/**
 * @see https://react.dev/reference/react-dom/components/textarea
 * @see https://react.dev/reference/react-dom/components/common#handling-focus-events
 * @see https://ui.shadcn.com/docs/components/button
 * @see https://lucide.dev/guide/packages/lucide-react
 */
import { type KeyboardEvent, useState } from "react";
import {
  ArrowUp,
  Image,
  ImagePlus,
  LoaderCircle,
  SquarePen,
  X,
} from "lucide-react";
import { toDataUrl } from "@/chat";
import { ChatAnswer } from "@/ChatAnswer";
import { Button } from "@/components/ui/button";
import { showError } from "@/error";
import type { Shape } from "@/shapes";
import { useChat } from "@/useChat";

type ChatPanelProps = {
  shapes: Shape[];
  getPicture: () => Promise<ArrayBuffer>;
};

/**
 * Renders the chat with Claude next to the canvas.
 *
 * - if Claude is not installed — renders nothing
 * - if the user is not signed in — shows a button that starts the sign-in
 * - attaches the canvas to the next message if it has changed since the last sent picture
 * - lets the user remove the canvas from the message and attach it again
 * - sends the message with Enter and shows the answer while it is being written
 * - keeps the keyboard events away from the shortcuts of the editor
 */
export function ChatPanel({ shapes, getPicture }: ChatPanelProps) {
  const chat = useChat();
  const [text, setText] = useState("");
  const [sentShapes, setSentShapes] = useState<Shape[] | null>(null);
  const [attachChoice, setAttachChoice] = useState<boolean | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);

  if (chat.access === "unavailable") {
    return null;
  }

  /** Tells whether the conversation does not contain the current canvas. */
  const isChanged = chat.messages.length === 0 || shapes !== sentShapes;

  /** Tells whether the next message contains the canvas. */
  const isAttached = shapes.length > 0 && (attachChoice ?? isChanged);

  const canSend =
    !chat.isAnswering && !chat.isStopped && !isPreparing && text.trim() !== "";

  /**
   * Sends the message.
   *
   * - clears the input
   * - renders the canvas if it is attached
   * - if the canvas cannot be rendered — restores the text and shows a message
   * - sends the text with the picture
   */
  async function handleSend() {
    if (!canSend) {
      return;
    }
    setText("");
    let pictureUrl: string | undefined;
    if (isAttached) {
      setIsPreparing(true);
      try {
        pictureUrl = await toDataUrl(await getPicture());
        setSentShapes(shapes);
      } catch (error) {
        setText(text);
        await showError(error, "Failed to attach the canvas");
        return;
      } finally {
        setIsPreparing(false);
      }
    }
    setAttachChoice(null);
    chat.send({ text: text.trim(), pictureUrl });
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
      aria-label="Chat"
      className="flex w-80 shrink-0 flex-col border-l text-sm"
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header className="flex items-center justify-between border-b py-1 pr-1 pl-4">
        <h2>Chat</h2>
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
                <p className="m-auto text-center text-muted-foreground">
                  Ask Claude about the canvas
                </p>
              )}
              {chat.messages.map((message, index) =>
                message.role === "user" ? (
                  <div
                    key={index}
                    className="ml-8 flex flex-col gap-2 self-end rounded-lg bg-secondary px-3 py-2"
                  >
                    {message.pictureUrl && (
                      <img
                        src={message.pictureUrl}
                        alt="Attached picture"
                        className="max-h-40 rounded-md object-contain"
                      />
                    )}
                    {message.text && (
                      <p className="wrap-anywhere whitespace-pre-wrap select-text">
                        {message.text}
                      </p>
                    )}
                  </div>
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
              {error}
            </div>
          </div>
          <div className="m-2 flex flex-col gap-2 rounded-lg border p-2 focus-within:border-ring">
            <textarea
              aria-label="Message"
              placeholder="Message"
              value={text}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={handleInputKeyDown}
              className="field-sizing-content max-h-40 min-h-10 resize-none px-1 outline-none placeholder:text-muted-foreground"
            />
            <div className="flex justify-between">
              {isAttached ? (
                <Button
                  variant="secondary"
                  size="sm"
                  title="Remove the canvas from the message"
                  onClick={() => setAttachChoice(false)}
                >
                  <Image />
                  Canvas attached
                  <X />
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  title="Attach the canvas to the message"
                  disabled={shapes.length === 0}
                  onClick={() => setAttachChoice(true)}
                >
                  <ImagePlus />
                  Attach canvas
                </Button>
              )}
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
        <div className="m-auto flex flex-col items-center gap-3 p-4 text-center">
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
