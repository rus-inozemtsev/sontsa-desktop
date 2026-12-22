/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { describe, expect, mock, test } from "bun:test";
import { handleMcpMessage } from "@/canvasTools";

/** Calls the tool that edits a text. */
function callEditText(
  input: object,
  editText: (id: number, text: string) => void,
) {
  return handleMcpMessage(
    {
      id: 1,
      method: "tools/call",
      params: { name: "edit_text", arguments: input },
    },
    { editText, moveObject: mock() },
  );
}

describe("handleMcpMessage", () => {
  test("lists the tools", () => {
    const { id, result } = handleMcpMessage(
      { id: 7, method: "tools/list" },
      { editText: mock(), moveObject: mock() },
    );
    expect(id).toBe(7);
    expect(result).toMatchObject({
      tools: [{ name: "edit_text" }, { name: "move_object" }],
    });
  });

  test("edits a text", () => {
    const editText = mock();
    const { result } = callEditText({ id: 3, text: "Hello" }, editText);
    expect(editText).toHaveBeenCalledWith(3, "Hello");
    expect(result).not.toHaveProperty("isError");
  });

  test("rejects an empty text", () => {
    const editText = mock();
    const { result } = callEditText({ id: 3, text: " " }, editText);
    expect(editText).not.toHaveBeenCalled();
    expect(result).toMatchObject({ isError: true });
  });

  test("returns the error of the canvas", () => {
    const { result } = callEditText({ id: 9, text: "Hello" }, () => {
      throw new Error("There is no text with this id");
    });
    expect(result).toEqual({
      content: [{ type: "text", text: "There is no text with this id" }],
      isError: true,
    });
  });

  test("moves an object and rejects an invalid point", () => {
    const moveObject = mock();
    const call = (input: object) =>
      handleMcpMessage(
        {
          id: 1,
          method: "tools/call",
          params: { name: "move_object", arguments: input },
        },
        { editText: mock(), moveObject },
      ).result;
    const start = { x: 1, y: 2 };
    expect(call({ id: 3, start })).not.toHaveProperty("isError");
    expect(moveObject).toHaveBeenCalledWith(3, start, undefined);
    expect(call({ id: 3, start: { x: 1 } })).toMatchObject({ isError: true });
    expect(moveObject).toHaveBeenCalledTimes(1);
  });

  test("rejects an unknown tool", () => {
    const { result } = handleMcpMessage(
      { id: 1, method: "tools/call", params: { name: "remove" } },
      { editText: mock(), moveObject: mock() },
    );
    expect(result).toMatchObject({ isError: true });
  });
});
