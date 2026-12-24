/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/FormData
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Window/fetch#exceptions
 * @see https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/timeout_static
 * @see https://core.telegram.org/api/links#share-links
 * @see https://v2.tauri.app/develop/calling-rust/
 * @see https://v2.tauri.app/plugin/opener/
 * @see https://v2.tauri.app/plugin/dialog/
 */
import { invoke } from "@tauri-apps/api/core";
import { confirm } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { IS_MAC } from "@/platform";

/** Address of the site. */
const SITE_URL = "https://sontsa.plotno.by";

/** Address of the API method that stores pictures. */
const UPLOAD_URL = `${SITE_URL}/api/files`;

/** Address of the site page that shows a shared picture. */
const VIEW_URL = `${SITE_URL}/view`;

/** Time limit of an upload, in milliseconds. */
const UPLOAD_TIMEOUT = 60 * 1000;

/** Text of the error that is shown when the API cannot be reached. */
const OFFLINE_MESSAGE =
  "The link needs an internet connection. Check the connection and try again. You can copy or save the picture without it.";

/**
 * Uploads a PNG picture.
 *
 * - sends the picture to the API
 * - if there is no connection or the time limit is exceeded — throws an error that explains it
 * - if the API rejects it — throws an error
 * - returns the address of the page with the picture
 */
export async function uploadPicture(picture: ArrayBuffer) {
  const body = new FormData();
  body.append("file", new Blob([picture], { type: "image/png" }), "sontsa.png");
  const response = await fetch(UPLOAD_URL, {
    method: "POST",
    body,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT),
  }).catch((error) => {
    throw new Error(OFFLINE_MESSAGE, { cause: error });
  });
  if (!response.ok) {
    throw new Error(`The picture cannot be uploaded: ${response.status}`);
  }
  const { id }: { id: string } = await response.json();
  return `${VIEW_URL}/${id}`;
}

/** App that receives a picture: its name, its link scheme and the action that passes the picture to it and returns the link if there is one. */
export type ShareApp = {
  name: string;
  scheme: string;
  doneCaption: string;
  share: (picture: ArrayBuffer) => Promise<string | null>;
};

/** Uploads a picture, opens an app with the link and returns the link. */
async function shareLink(
  picture: ArrayBuffer,
  getAppUrl: (parameter: string) => string,
) {
  const link = await uploadPicture(picture);
  await openUrl(getAppUrl(encodeURIComponent(link)));
  return link;
}

/**
 * Passes a picture to Claude through the clipboard.
 *
 * - copies the picture
 * - shows a dialog that explains how to paste it into a chat
 * - if the user agrees — opens Claude
 */
async function shareWithClaude(picture: ArrayBuffer) {
  await invoke("copy_png", picture);
  const isConfirmed = await confirm(
    `Open a chat in Claude and press ${IS_MAC ? "⌘V" : "Ctrl+V"} to paste it.`,
    { title: "The picture is copied to the clipboard", okLabel: "Open Claude" },
  );
  if (isConfirmed) {
    await invoke("open_app", { scheme: "claude" });
  }
  return null;
}

/** Supported apps: messengers receive a link, Claude receives the picture through the clipboard. */
const APPS: ShareApp[] = [
  {
    name: "Telegram",
    scheme: "tg",
    doneCaption: "Opened",
    share: (picture) =>
      shareLink(picture, (link) => `tg://msg_url?url=${link}`),
  },
  {
    name: "WhatsApp",
    scheme: "whatsapp",
    doneCaption: "Opened",
    share: (picture) =>
      shareLink(picture, (link) => `whatsapp://send?text=${link}`),
  },
  {
    name: "Claude",
    scheme: "claude",
    doneCaption: "Copied",
    share: shareWithClaude,
  },
];

/** Returns the supported apps that are installed on the computer. */
export async function getInstalledApps() {
  const installed = await Promise.all(
    APPS.map(({ scheme }) =>
      invoke<boolean>("is_scheme_supported", { scheme }),
    ),
  );
  return APPS.filter((_, index) => installed[index]);
}
