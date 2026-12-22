/**
 * @see https://modelcontextprotocol.io/specification/2025-11-25/server/tools
 * @see https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
 * @see https://code.claude.com/docs/en/agent-sdk/custom-tools
 */

/** Changes of the canvas that the tools can make. Each one throws an error if the change is not possible. */
export type CanvasActions = {
  editText: (id: number, text: string) => void;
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

/** Tools that Claude can use. */
const TOOLS: CanvasTool[] = [
  {
    name: "edit_text",
    description:
      "Replaces the whole text of a text label on the canvas. The position, the color and the font size stay the same. It cannot change text inside a screenshot.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer", description: "Id of the label from the list" },
        text: {
          type: "string",
          description: "Complete new text of the label with its line breaks",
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
