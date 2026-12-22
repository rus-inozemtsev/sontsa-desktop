/**
 * @see https://v2.tauri.app/plugin/dialog/
 */
import { message } from "@tauri-apps/plugin-dialog";

/** Shows a system message with the text of an error. */
export async function showError(error: unknown, title?: string) {
  await message(String(error), { title, kind: "error" });
}
