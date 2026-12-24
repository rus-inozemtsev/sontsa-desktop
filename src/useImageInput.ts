/**
 * @see https://v2.tauri.app/develop/calling-frontend/
 * @see https://react.dev/reference/react/useEffectEvent
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Element/paste_event
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API/File_drag_and_drop
 * @see https://v2.tauri.app/reference/config/#dragdropenabled
 */
import { useEffect, useEffectEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { showError } from "@/error";
import { IS_MAC } from "@/platform";

/** Event that delivers a new screenshot as a data URL. */
const SCREENSHOT_EVENT = "screenshot-captured";

/** Event that tells that another program opened pictures in the app. */
const OPENED_EVENT = "pictures-opened";

/**
 * Receives new images for the scene.
 *
 * - listens to screenshots, pasted and dropped files
 * - on macOS — takes the pictures that other programs opened, also before the start of the editor
 * - passes the address of each image to the callback and tells whether it is a new picture or an addition to the open one
 * - if the image cannot be added — shows a message
 */
export function useImageInput(
  onImage: (url: string, isNewPicture: boolean) => Promise<void>,
) {
  const handleImage = useEffectEvent(
    async (url: string, isNewPicture: boolean) => {
      try {
        await onImage(url, isNewPicture);
      } catch (error) {
        await showError(error, "Failed to add the image");
      }
    },
  );

  useEffect(() => {
    const unlisten = listen<string>(SCREENSHOT_EVENT, ({ payload }) =>
      handleImage(payload, true),
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  const takeOpenedPictures = useEffectEvent(async () => {
    try {
      for (const url of await invoke<string[]>("take_opened_pictures")) {
        await handleImage(url, true);
      }
    } catch (error) {
      await showError(error, "Failed to open the picture");
    }
  });

  useEffect(() => {
    if (!IS_MAC) {
      return;
    }
    const unlisten = listen(OPENED_EVENT, () => takeOpenedPictures());
    unlisten.then(() => takeOpenedPictures());
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    /**
     * Adds the images that are pasted or dropped.
     *
     * - selects the image files from the transferred data
     * - prevents the default action if there are images
     * - adds each image as a new layer of the open picture
     */
    async function handleTransfer(event: Event, data: DataTransfer | null) {
      const images = Array.from(data?.files ?? []).filter((file) =>
        file.type.startsWith("image/"),
      );
      if (images.length > 0) {
        event.preventDefault();
      }
      for (const image of images) {
        await handleImage(URL.createObjectURL(image), false);
      }
    }
    function handlePaste(event: ClipboardEvent) {
      handleTransfer(event, event.clipboardData);
    }
    /** Allows files to be dropped on the window. */
    function handleDragOver(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }
    }
    /** Adds dropped images and prevents the window from opening dropped files. */
    function handleDrop(event: DragEvent) {
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
        handleTransfer(event, event.dataTransfer);
      }
    }
    window.addEventListener("paste", handlePaste);
    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("paste", handlePaste);
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);
}
