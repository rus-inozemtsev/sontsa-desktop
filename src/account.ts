/**
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://react.dev/reference/react/useSyncExternalStore
 */
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Name and email of the signed-in user. */
export type Account = { name: string | null; email: string };

/** Account that was loaded last, or null if the user is not signed in. */
let account: Account | null = null;

/** Callbacks that run after the account changes. */
const listeners = new Set<() => void>();

/** Replaces the account and updates the interface. */
function setAccount(next: Account | null) {
  account = next;
  for (const listener of listeners) {
    listener();
  }
}

/** Loads the saved account. */
export async function loadAccount() {
  setAccount(await invoke<Account | null>("get_account"));
}

/** Signs the user in through the browser. Nothing changes if a newer attempt has replaced this one. */
export async function signIn() {
  const next = await invoke<Account | null>("sign_in");
  if (next) {
    setAccount(next);
  }
}

/** Signs the user out. */
export async function signOut() {
  await invoke("sign_out");
  setAccount(null);
}

/** Adds a callback and returns the function that removes it. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the account and updates the component when it changes. */
export function useAccount() {
  return useSyncExternalStore(subscribe, () => account);
}
