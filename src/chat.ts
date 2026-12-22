/**
 * @see https://code.claude.com/docs/en/headless
 * @see https://platform.claude.com/docs/en/build-with-claude/streaming
 * @see https://platform.claude.com/docs/en/build-with-claude/vision
 * @see https://developer.mozilla.org/en-US/docs/Web/API/FileReader/readAsDataURL
 */

/** Message of the conversation. */
export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
};

/** Change of the canvas since the previous message: a data URL of its picture, or null if it is empty now. */
export type CanvasUpdate = string | null;

/** Text that tells Claude that the canvas has no content. */
const EMPTY_CANVAS_NOTE = "[The canvas is empty now]";

/** Meaning of an output line: a part of the answer or the end of the answer. */
export type ChatOutput =
  { type: "text"; text: string } | { type: "end"; error?: string };

/** Tells whether an error of Claude asks the user to sign in. */
export function isSignInError(error: string) {
  return error.includes("/login");
}

/** Converts a PNG picture to a data URL. */
export function toDataUrl(picture: ArrayBuffer) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([picture], { type: "image/png" }));
  });
}

/**
 * Builds the input for a user message.
 *
 * - changed canvas — adds its picture
 * - emptied canvas — adds a note about it
 * - unchanged canvas — adds nothing
 * - adds the text
 */
export function createInput(text: string, canvas?: CanvasUpdate) {
  const content: object[] = [];
  if (canvas === null) {
    content.push({ type: "text", text: EMPTY_CANVAS_NOTE });
  } else if (canvas) {
    const data = canvas.slice(canvas.indexOf(",") + 1);
    content.push({
      type: "image",
      source: { type: "base64", media_type: "image/png", data },
    });
  }
  content.push({ type: "text", text });
  return { type: "user", message: { role: "user", content } };
}

/**
 * Reads a line of the output.
 *
 * - part of a text — returns the text
 * - result — returns the end of the answer with the error if there is one
 * - other lines — returns nothing
 */
export function parseOutput(line: string): ChatOutput | null {
  const output = JSON.parse(line);
  if (output.type === "result") {
    return {
      type: "end",
      error: output.is_error
        ? output.result || "The answer is not available"
        : undefined,
    };
  }
  const delta = output.type === "stream_event" ? output.event.delta : null;
  return delta?.type === "text_delta"
    ? { type: "text", text: delta.text }
    : null;
}

/** Adds a part of the answer to the last message or starts a new answer. */
export function appendAnswer(
  messages: ChatMessage[],
  text: string,
): ChatMessage[] {
  const last = messages.slice(-1)[0];
  return last?.role === "assistant"
    ? [...messages.slice(0, -1), { ...last, text: last.text + text }]
    : [...messages, { role: "assistant", text }];
}
