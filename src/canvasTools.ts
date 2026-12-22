/**
 * @see https://modelcontextprotocol.io/specification/2025-11-25/server/tools
 * @see https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
 * @see https://code.claude.com/docs/en/agent-sdk/custom-tools
 */

import type { Point } from "@/shapes";

/** Changes of the canvas that the tools can make. Each one throws an error if the change is not possible. */
export type CanvasActions = {
  editText: (id: number, text: string) => void;
  moveObject: (id: number, start: Point, end?: Point) => void;
};

/** JSON-RPC message of the Model Context Protocol. */
export type McpMessage = {
  id?: number | string;
  method: string;
  params?: Record<string, unknown>;
};

/** Tool with its description for Claude and the function that runs it and returns the result for Claude. */
type CanvasTool = {
  name: string;
  description: string;
  inputSchema: object;
  run: (actions: CanvasActions, input: Record<string, unknown>) => string;
};

/** Schema of a point in the pixels of the picture. */
const POINT_SCHEMA = {
  type: "object",
  properties: { x: { type: "number" }, y: { type: "number" } },
  required: ["x", "y"],
  additionalProperties: false,
};

/** Tells whether a value is a point. */
function isPoint(value: unknown): value is Point {
  const point = value as Point | null | undefined;
  return Number.isFinite(point?.x) && Number.isFinite(point?.y);
}

/** Tools that Claude can use. */
const TOOLS: CanvasTool[] = [
  {
    name: "edit_text",
    description:
      "Replaces the whole text of a text object on the canvas. The position, the color and the font size stay the same. It cannot change text inside a screenshot.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", description: "Id of the text from the list" },
        text: {
          type: "string",
          description: "Complete new text of the object with its line breaks",
        },
      },
      required: ["id", "text"],
      additionalProperties: false,
    },
    run(actions, { id, text }) {
      if (typeof id !== "number" || typeof text !== "string" || !text.trim()) {
        throw new Error(
          "The id must be a number and the text must not be empty",
        );
      }
      actions.editText(id, text);
      return "The text is changed";
    },
  },
  {
    name: "move_object",
    description:
      "Changes the position of an object on the canvas. The coordinates are pixels of the latest picture of the canvas, as in the list of objects. The color, the outline width and the text stay the same.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", description: "Id of the object from the list" },
        start: {
          ...POINT_SCHEMA,
          description:
            "New start of an arrow or a line, or new top left corner of another object",
        },
        end: {
          ...POINT_SCHEMA,
          description:
            "New end of an arrow (its tip) or a line, or new bottom right corner of a rectangle or an ellipse. Without it the whole object moves and keeps its size. Texts, images and pen strokes always keep their size.",
        },
      },
      required: ["id", "start"],
      additionalProperties: false,
    },
    run(actions, { id, start, end }) {
      if (
        typeof id !== "number" ||
        !isPoint(start) ||
        (end !== undefined && !isPoint(end))
      ) {
        throw new Error(
          "The id must be a number and the points must have x and y",
        );
      }
      actions.moveObject(id, start, end);
      return "The object is moved";
    },
  },
];

/**
 * Runs a tool.
 *
 * - finds the tool by its name and runs it with the arguments
 * - returns its result, or the text of the error if it fails
 */
function callTool(
  actions: CanvasActions,
  { name, arguments: input }: Record<string, unknown>,
) {
  try {
    const tool = TOOLS.find((item) => item.name === name);
    if (!tool) {
      throw new Error("There is no such tool");
    }
    const text = tool.run(actions, (input ?? {}) as Record<string, unknown>);
    return { content: [{ type: "text", text }] };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return { content: [{ type: "text", text }], isError: true };
  }
}

/** Returns the result of a protocol method. */
function getResult(
  { method, params = {} }: McpMessage,
  actions: CanvasActions,
): object {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: "canvas", version: "1.0.0" },
      };
    case "tools/list":
      return {
        tools: TOOLS.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      };
    case "tools/call":
      return callTool(actions, params);
    default:
      return {};
  }
}

/** Handles a message for the server of the canvas tools and returns the response. */
export function handleMcpMessage(message: McpMessage, actions: CanvasActions) {
  return {
    jsonrpc: "2.0",
    id: message.id,
    result: getResult(message, actions),
  };
}
