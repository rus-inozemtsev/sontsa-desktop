/**
 * @see https://code.claude.com/docs/en/headless
 * @see https://platform.claude.com/docs/en/build-with-claude/streaming
 * @see https://platform.claude.com/docs/en/build-with-claude/vision
 * @see https://code.claude.com/docs/en/agent-sdk/custom-tools
 * @see https://developer.mozilla.org/en-US/docs/Web/API/FileReader/readAsDataURL
 */
import type { McpMessage } from "@/canvasTools";
import type { Point, Shape } from "@/shapes";

/** Message of the conversation. */
export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
};

/** Position of an object in the pixels of the picture. */
export type ObjectPosition = { start: Point; end: Point };

/** Object of the canvas with its position before the last changes that Claude made, if there were any. */
export type CanvasObject = ObjectPosition & {
  id: number;
  type: Shape["type"];
  text?: string;
  previous?: ObjectPosition;
};

/** Change of the canvas since the previous message: a data URL of its picture with its objects, or null if it is empty now. */
export type CanvasUpdate = { picture: string; objects: CanvasObject[] } | null;

/** Text that tells Claude that the canvas has no content. */
const EMPTY_CANVAS_NOTE = "[The canvas is empty now]";

/** Text that separates the parts of an answer before and after a tool call. */
const PARAGRAPH_BREAK = "\n\n";

/** Meaning of an output line: a part of the answer, a message for the canvas tools, a failed connection or the end of the answer. */
export type ChatOutput =
  | { type: "text"; text: string }
  | { type: "mcp"; requestId: string; message: McpMessage }
  | { type: "offline" }
  | { type: "end"; error?: string };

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
 * - changed canvas — adds its picture and the list of its objects
 * - emptied canvas — adds a note about it
 * - unchanged canvas — adds nothing
 * - adds the text
 */
export function createInput(text: string, canvas?: CanvasUpdate) {
  const content: object[] = [];
  if (canvas === null) {
    content.push({ type: "text", text: EMPTY_CANVAS_NOTE });
  } else if (canvas) {
    const { picture, objects } = canvas;
    const data = picture.slice(picture.indexOf(",") + 1);
    content.push(
      {
        type: "image",
        source: { type: "base64", media_type: "image/png", data },
      },
      { type: "text", text: `[Objects: ${JSON.stringify(objects)}]` },
    );
  }
  content.push({ type: "text", text });
  return { type: "user", message: { role: "user", content } };
}

/** Builds the input that answers a message for the canvas tools. */
export function createMcpInput(requestId: string, response: object) {
  return {
    type: "control_response",
    response: {
      subtype: "success",
      request_id: requestId,
      response: { mcp_response: response },
    },
  };
}

/**
 * Reads a line of the output.
 *
 * - message for the canvas tools — returns the message
 * - repeated request after a failed connection — returns the failure
 * - start of a text — returns a paragraph break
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
  if (
    output.type === "control_request" &&
    output.request.subtype === "mcp_message"
  ) {
    return {
      type: "mcp",
      requestId: output.request_id,
      message: output.request.message,
    };
  }
  if (
    output.type === "system" &&
    output.subtype === "api_retry" &&
    output.error_status === null
  ) {
    return { type: "offline" };
  }
  if (output.type !== "stream_event") {
    return null;
  }
  const { content_block: block, delta } = output.event;
  if (block?.type === "text") {
    return { type: "text", text: PARAGRAPH_BREAK };
  }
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
