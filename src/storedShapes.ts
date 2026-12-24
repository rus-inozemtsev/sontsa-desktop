import type { ImageShape, Shape } from "@/shapes";

/** Shape in a file: an image has the name of its file instead of the address. */
export type StoredShape =
  | Exclude<Shape, { type: "image" }>
  | (Omit<ImageShape, "url"> & { file: string });

/** Extension of an image without a known type. */
const DEFAULT_EXTENSION = "bin";

/** Media types that do not match the extensions of their files. */
const MEDIA_TYPES: Record<string, string> = { svg: "image/svg+xml" };

/** Returns the extension of the file for an image with a media type. */
export function getExtension(mediaType: string) {
  return /^image\/([a-z0-9]+)/.exec(mediaType)?.[1] ?? DEFAULT_EXTENSION;
}

/** Returns the media type of an image by its file name. */
export function getMediaType(fileName: string) {
  const extension = fileName.split(".").pop() ?? "";
  return MEDIA_TYPES[extension] ?? `image/${extension}`;
}

/** Replaces the addresses of the images with the names of their files. */
export function toStored(
  shapes: Shape[],
  files: ReadonlyMap<string, string>,
): StoredShape[] {
  return shapes.map((shape) => {
    if (shape.type !== "image") {
      return shape;
    }
    const { url, ...image } = shape;
    const file = files.get(url);
    if (!file) {
      throw new Error("The image is not saved");
    }
    return { ...image, file };
  });
}

/** Replaces the names of the image files with the addresses of the images. */
export function fromStored(
  shapes: StoredShape[],
  urls: ReadonlyMap<string, string>,
): Shape[] {
  return shapes.map((shape) => {
    if (shape.type !== "image") {
      return shape;
    }
    const { file, ...image } = shape;
    const url = urls.get(file);
    if (!url) {
      throw new Error("The image is not loaded");
    }
    return { ...image, url };
  });
}
