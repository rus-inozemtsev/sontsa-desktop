/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { describe, expect, test } from "bun:test";
import { appendAnswer, createInput, parseOutput } from "@/chat";

describe("createInput", () => {
  test("puts the picture before the text", () => {
    const input = createInput({
      text: "What is this?",
      pictureUrl: "data:image/png;base64,AAAA",
    });
    expect(input.message.content).toEqual([
      {
        type: "image",
        source: { type: "base64", media_type: "image/png", data: "AAAA" },
      },
      { type: "text", text: "What is this?" },
    ]);
  });

  test("leaves out an empty text and a missing picture", () => {
    expect(
      createInput({ text: "", pictureUrl: "data:image/png;base64,AAAA" })
        .message.content,
    ).toHaveLength(1);
    expect(createInput({ text: "Hi" }).message.content).toEqual([
      { type: "text", text: "Hi" },
    ]);
  });
});

describe("parseOutput", () => {
  test("returns a part of the text", () => {
    const line = JSON.stringify({
      type: "stream_event",
      event: {
        type: "content_block_delta",
        delta: { type: "text_delta", text: "Hel" },
      },
    });
    expect(parseOutput(line)).toEqual({ type: "text", text: "Hel" });
  });

  test("ignores reasoning and service lines", () => {
    const thinking = JSON.stringify({
      type: "stream_event",
      event: { delta: { type: "thinking_delta", thinking: "Hm" } },
    });
    const start = JSON.stringify({
      type: "stream_event",
      event: { type: "message_start" },
    });
    const init = JSON.stringify({ type: "system", subtype: "init" });
    expect([thinking, start, init].map(parseOutput)).toEqual([
      null,
      null,
      null,
    ]);
  });

  test("returns the end of the answer", () => {
    const success = JSON.stringify({
      type: "result",
      is_error: false,
      result: "Hello",
    });
    const failure = JSON.stringify({
      type: "result",
      is_error: true,
      result: "Limit reached",
    });
    expect(parseOutput(success)).toEqual({ type: "end", error: undefined });
    expect(parseOutput(failure)).toEqual({
      type: "end",
      error: "Limit reached",
    });
  });
});

test("appendAnswer starts an answer and extends it", () => {
  const question = { role: "user", text: "Hi" } as const;
  const started = appendAnswer([question], "Hel");
  expect(appendAnswer(started, "lo")).toEqual([
    question,
    { role: "assistant", text: "Hello" },
  ]);
});
