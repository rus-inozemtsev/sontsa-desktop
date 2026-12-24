/**
 * @see https://v2.tauri.app/develop/calling-rust/#accessing-raw-request
 * @see https://react.dev/reference/react/useSyncExternalStore
 * @see https://developer.mozilla.org/en-US/docs/Web/API/URL/revokeObjectURL_static
 */
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { showError } from "@/error";
import type { Shape } from "@/shapes";
import { sortSnapshots } from "@/snapshotGroups";
import {
  fromStored,
  getExtension,
  getMediaType,
  type StoredShape,
  toStored,
} from "@/storedShapes";
import { renderThumbnail } from "@/thumbnail";

/** Description of a saved picture. The version of the thumbnail changes with its file. */
export type Snapshot = {
  id: string;
  createdAt: string;
  link: string | null;
  isPinned: boolean;
  thumbnail: { path: string; version: number } | null;
};

/** Content of the canvas: the id of its picture after the first save, the names of the image files by their addresses and the shapes that were saved last. */
export type Scene = {
  id: string | null;
  files: Map<string, string>;
  savedShapes: Shape[];
};

/** Scene with its shapes. */
export type LoadedScene = { scene: Scene; shapes: Shape[] };

/** Saved pictures from the newest to the oldest and the id of the open one. */
type SnapshotState = { snapshots: Snapshot[]; openId: string | null };

/** Key of the stored id of the picture that was open last. */
const OPEN_KEY = "open-snapshot";

/** Time without changes after which the thumbnail is rendered, in milliseconds. */
const THUMBNAIL_DELAY = 500;

/** Current state of the list. */
let state: SnapshotState = { snapshots: [], openId: null };

/** Callbacks that run after the state is changed. */
const listeners = new Set<() => void>();

/** Scene that the canvas shows. */
let openScene: Scene | null = null;

/** End of the last operation with the files. */
let queue: Promise<unknown> = Promise.resolve();

/** Thumbnail that waits for the end of the changes. */
let pendingThumbnail: (LoadedScene & { timer: Timer }) | null = null;

/** Tells whether the user has seen the error of the last save. */
let isErrorShown = false;

/** Tells whether the state of the previous start is restored. Until then the stored id is not changed. */
let isRestored = false;

/** Result of the restoration at the start. */
let restoration: Promise<LoadedScene | null> | null = null;

/** Changes the state and updates the interface. */
function setState(changes: Partial<SnapshotState>) {
  state = { ...state, ...changes };
  for (const listener of listeners) {
    listener();
  }
}

/** Runs an operation with the files after the previous ones. */
function enqueue<Result>(operation: () => Promise<Result>) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

/** Adds a picture to the list or replaces its description. */
function updateSnapshot(snapshot: Snapshot) {
  const others = state.snapshots.filter(({ id }) => id !== snapshot.id);
  setState({ snapshots: sortSnapshots([...others, snapshot]) });
}

/** Removes a picture from the list. */
function removeSnapshot(id: string) {
  setState({ snapshots: state.snapshots.filter((item) => item.id !== id) });
}

/** After the restoration, remembers the id of the open picture for the next start and marks it in the list. */
function updateOpenId() {
  if (!isRestored) {
    return;
  }
  const openId = openScene?.id ?? null;
  if (openId === null) {
    localStorage.removeItem(OPEN_KEY);
  } else {
    localStorage.setItem(OPEN_KEY, openId);
  }
  if (openId !== state.openId) {
    setState({ openId });
  }
}

/** Creates an empty scene. */
export function createScene(): Scene {
  return { id: null, files: new Map(), savedShapes: [] };
}

/** Sets the scene that the canvas shows. */
export function setOpenScene(scene: Scene) {
  openScene = scene;
  updateOpenId();
}

/**
 * Writes the images that have no files yet.
 *
 * - reads the bytes of each image from its address
 * - writes them to a new file and remembers its name
 */
async function storeImages(id: string, files: Scene["files"], shapes: Shape[]) {
  for (const shape of shapes) {
    if (shape.type !== "image" || files.has(shape.url)) {
      continue;
    }
    const image = await (await fetch(shape.url)).blob();
    const name = await invoke<string>(
      "save_snapshot_image",
      await image.arrayBuffer(),
      {
        headers: {
          "snapshot-id": id,
          "image-extension": getExtension(image.type),
        },
      },
    );
    files.set(shape.url, name);
  }
}

/** Writes the thumbnail of a scene. */
async function storeThumbnail({ scene, shapes }: LoadedScene) {
  if (scene.id === null) {
    return;
  }
  const picture = await renderThumbnail(shapes);
  updateSnapshot(
    await invoke<Snapshot>("save_snapshot_thumbnail", picture, {
      headers: { "snapshot-id": scene.id },
    }),
  );
}

/** Starts to render the thumbnail that waits for the end of the changes. */
function flushThumbnail() {
  if (!pendingThumbnail) {
    return;
  }
  const pending = pendingThumbnail;
  pendingThumbnail = null;
  clearTimeout(pending.timer);
  enqueue(() => storeThumbnail(pending)).catch((error) =>
    console.error("Failed to save the thumbnail:", error),
  );
}

/** Renders the thumbnail of a scene after the end of its changes. */
function scheduleThumbnail(loaded: LoadedScene) {
  clearTimeout(pendingThumbnail?.timer);
  const timer = setTimeout(flushThumbnail, THUMBNAIL_DELAY);
  pendingThumbnail = { ...loaded, timer };
}

/**
 * Writes a scene to its files.
 *
 * - first save — creates the picture
 * - writes the new images and the shapes
 * - updates the list
 */
async function storeScene(scene: Scene, shapes: Shape[]) {
  const id = scene.id ?? (await invoke<string>("create_snapshot"));
  scene.id = id;
  await storeImages(id, scene.files, shapes);
  updateSnapshot(
    await invoke<Snapshot>("save_snapshot", {
      id,
      shapes: toStored(shapes, scene.files),
    }),
  );
  if (scene === openScene) {
    updateOpenId();
  }
}

/**
 * Saves the changes of a scene.
 *
 * - no changes or no shapes — does nothing
 * - writes the scene and schedules its thumbnail
 * - if it fails — lets the next save repeat it and shows the first error
 */
export function saveScene(scene: Scene, shapes: Shape[]) {
  if (shapes === scene.savedShapes || shapes.length === 0) {
    return;
  }
  scene.savedShapes = shapes;
  scheduleThumbnail({ scene, shapes });
  enqueue(() => storeScene(scene, shapes)).then(
    () => {
      isErrorShown = false;
    },
    (error) => {
      scene.savedShapes = [];
      console.error("Failed to save the picture:", error);
      if (!isErrorShown) {
        isErrorShown = true;
        showError(error, "Failed to save the picture in the list");
      }
    },
  );
}

/** Releases the images of a scene that is not shown any more after its last save. */
export function closeScene(scene: Scene) {
  flushThumbnail();
  enqueue(async () => {
    for (const url of scene.files.keys()) {
      URL.revokeObjectURL(url);
    }
  });
}

/** Loads the images of a saved picture and returns their addresses by the names of the files. */
async function loadImages(id: string, shapes: StoredShape[]) {
  const names = new Set(
    shapes.flatMap((shape) => (shape.type === "image" ? [shape.file] : [])),
  );
  const urls = new Map<string, string>();
  for (const name of names) {
    const image = await invoke<ArrayBuffer>("read_snapshot_image", {
      id,
      name,
    });
    const blob = new Blob([image], { type: getMediaType(name) });
    urls.set(name, URL.createObjectURL(blob));
  }
  return urls;
}

/** Loads a saved picture. */
export function loadScene(id: string): Promise<LoadedScene> {
  flushThumbnail();
  return enqueue(async () => {
    const stored = await invoke<StoredShape[]>("read_snapshot", { id });
    const urls = await loadImages(id, stored);
    const files = new Map(Array.from(urls, ([name, url]) => [url, name]));
    const shapes = fromStored(stored, urls);
    return { scene: { id, files, savedShapes: shapes }, shapes };
  });
}

/** Loads the list of the saved pictures. */
async function loadSnapshots() {
  const snapshots = await enqueue(() => invoke<Snapshot[]>("list_snapshots"));
  setState({ snapshots: sortSnapshots(snapshots) });
}

/**
 * Loads the list and the picture that was open last.
 *
 * - returns nothing if there is no such picture
 * - renders the thumbnail again, since the app could stop before it was saved
 */
async function restore() {
  const id = localStorage.getItem(OPEN_KEY);
  await loadSnapshots();
  if (!id || !state.snapshots.some((snapshot) => snapshot.id === id)) {
    return null;
  }
  const loaded = await loadScene(id);
  scheduleThumbnail(loaded);
  return loaded;
}

/** Restores the state of the previous start once and returns the same result after that. */
export function restoreLastScene() {
  restoration ??= restore().finally(() => {
    isRestored = true;
  });
  return restoration;
}

/** After the restoration, erases the pictures whose retention period has expired, except for the open one, and updates the list. */
export async function cleanSnapshots() {
  await restoreLastScene().catch(() => null);
  await enqueue(() =>
    invoke("clean_snapshots", { openId: localStorage.getItem(OPEN_KEY) }),
  );
  await loadSnapshots();
}

/** Remembers the link to the shared picture of a scene. */
export async function saveLink(scene: Scene, link: string) {
  await enqueue(async () => {
    if (scene.id !== null) {
      const { id } = scene;
      updateSnapshot(await invoke("set_snapshot_link", { id, link }));
    }
  });
}

/** Pins or unpins a picture. */
export async function setPinned(id: string, isPinned: boolean) {
  await enqueue(async () =>
    updateSnapshot(await invoke("set_snapshot_pinned", { id, isPinned })),
  );
}

/** Deletes a picture so that it can be restored. */
export async function deleteSnapshot(id: string) {
  removeSnapshot(id);
  try {
    await enqueue(() => invoke("delete_snapshot", { id }));
  } catch (error) {
    await loadSnapshots();
    throw error;
  }
}

/** Restores a deleted picture. */
export async function restoreSnapshot(id: string) {
  await enqueue(async () =>
    updateSnapshot(await invoke("restore_snapshot", { id })),
  );
}

/** Erases the deleted pictures. */
export async function purgeSnapshots() {
  await enqueue(() => invoke("purge_snapshots"));
}

/** Waits until all changes are saved. */
export async function flushSnapshots() {
  flushThumbnail();
  await queue;
}

/** Adds a callback and returns the function that removes it. */
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Returns the saved pictures and the id of the open one, and updates the component when they change. */
export function useSnapshots() {
  return useSyncExternalStore(subscribe, () => state);
}
