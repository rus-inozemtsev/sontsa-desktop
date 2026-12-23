/**
 * @see https://v2.tauri.app/develop/calling-rust/#channels
 * @see https://react.dev/reference/react/useEffect
 */
import { useEffect, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { type CanvasActions, handleMcpMessage } from "@/canvasTools";
import {
  appendAnswer,
  type CanvasUpdate,
  type ChatMessage,
  createInput,
  createMcpInput,
  isSignInError,
  parseOutput,
} from "@/chat";

/** Message about the conversation from the native side. */
type ChatEvent = { type: "line" | "exit"; data: string };

/** State of the access: not known, no tool, no account, sign-in in the browser, ready. */
type Access =
  "unknown" | "not-installed" | "signed-out" | "signing-in" | "ready";

/**
 * Controls the conversation with Claude.
 *
 * - finds out at the start whether Claude is installed and whether the user is signed in
 * - starts the conversation with the first message
 * - collects the answer while it is being written
 * - runs the canvas tools that Claude calls
 * - stops the conversation when a new one is requested
 */
export function useChat(actions: CanvasActions) {
  const actionsRef = useRef(actions);
  const channelRef = useRef<Channel<ChatEvent> | null>(null);
  const signInRef = useRef(0);
  const [access, setAccess] = useState<Access>("unknown");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isAnswering, setIsAnswering] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isStopped, setIsStopped] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    actionsRef.current = actions;
  });

  /** Updates the access after a check of the account. */
  async function checkAccount() {
    const isSignedIn = await invoke<boolean>("is_chat_signed_in");
    setAccess(isSignedIn ? "ready" : "signed-out");
  }

  useEffect(() => {
    async function checkAccess() {
      if (await invoke<boolean>("is_chat_available")) {
        await checkAccount();
      } else {
        setAccess("not-installed");
      }
    }
    checkAccess().catch((reason) =>
      console.error("Failed to check the access to Claude:", reason),
    );
  }, []);

  /**
   * Finishes the answer with an error.
   *
   * - shows the error
   * - if the error asks to sign in — offers the sign-in
   * - otherwise — checks the account
   */
  function fail(reason: unknown) {
    const message = String(reason);
    setIsAnswering(false);
    setIsOffline(false);
    setError(message);
    if (isSignInError(message)) {
      setAccess("signed-out");
      return;
    }
    checkAccount().catch(console.error);
  }

  /**
   * Handles an event of the conversation.
   *
   * - failed connection — reports it until the next event
   * - part of the answer — adds it to the messages
   * - message for the canvas tools — handles it and sends the response
   * - end of the answer — allows the next message and shows the error if there is one
   * - end of the process — stops the conversation
   */
  function handleEvent({ type, data }: ChatEvent) {
    if (type === "exit") {
      setIsStopped(true);
      fail(data || "The chat has stopped. Start a new one.");
      return;
    }
    const output = parseOutput(data);
    if (output) {
      setIsOffline(output.type === "offline");
    }
    if (output?.type === "text") {
      setMessages((current) => appendAnswer(current, output.text));
    } else if (output?.type === "mcp") {
      const response = handleMcpMessage(output.message, actionsRef.current);
      invoke("send_chat_message", {
        message: createMcpInput(output.requestId, response),
      }).catch(fail);
    } else if (output?.type === "end" && output.error) {
      fail(output.error);
    } else if (output?.type === "end") {
      setIsAnswering(false);
    }
  }

  /** Starts the conversation if it is not started. */
  async function start() {
    if (channelRef.current) {
      return;
    }
    const channel = new Channel<ChatEvent>();
    channel.onmessage = (event) => {
      if (channelRef.current === channel) {
        handleEvent(event);
      }
    };
    channelRef.current = channel;
    try {
      await invoke("start_chat", { events: channel });
    } catch (reason) {
      channelRef.current = null;
      throw reason;
    }
  }

  /** Shows a user message and sends it to Claude with the change of the canvas if there is one. */
  async function send(text: string, canvas?: CanvasUpdate) {
    setMessages((current) => [...current, { role: "user", text }]);
    setIsAnswering(true);
    setError(null);
    try {
      await start();
      await invoke("send_chat_message", {
        message: createInput(text, canvas),
      });
    } catch (reason) {
      fail(reason);
    }
  }

  /** Stops the conversation and clears the messages. */
  async function reset() {
    channelRef.current = null;
    setMessages([]);
    setIsAnswering(false);
    setIsOffline(false);
    setIsStopped(false);
    setError(null);
    await invoke("stop_chat");
  }

  /**
   * Signs the user in through the browser.
   *
   * - starts the sign-in, which replaces the previous attempt
   * - ignores the result if a newer attempt is started
   * - clears the conversation that was started without an account
   */
  async function signIn() {
    const attempt = ++signInRef.current;
    setAccess("signing-in");
    setError(null);
    try {
      await invoke("sign_in_to_chat");
      if (attempt === signInRef.current) {
        await reset();
        setAccess("ready");
      }
    } catch (reason) {
      if (attempt === signInRef.current) {
        setAccess("signed-out");
        setError(String(reason));
      }
    }
  }

  return {
    access,
    messages,
    isAnswering,
    isOffline,
    isStopped,
    error,
    send,
    reset,
    signIn,
  };
}
