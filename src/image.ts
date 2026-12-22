/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/HTMLImageElement/decode
 * @see https://www.w3.org/TR/png-3/#5Chunk-layout
 * @see https://www.w3.org/TR/png-3/#11pHYs
 */
import { IS_MAC } from "@/platform";

/** Length of the signature at the start of a PNG file, in bytes. */
const PNG_SIGNATURE_LENGTH = 8;

/** Length of the fields of a PNG chunk other than its data, in bytes. */
const CHUNK_OVERHEAD = 12;

/** Pixel density that macOS writes to screenshots of Retina displays, in pixels per meter. */
const RETINA_DENSITY = 5669;

/** Number of image pixels per screen point on a Retina display. */
const RETINA_SCALE = 2;

/**
 * Returns the number of pixels per screen point of an image.
 *
 * - reads the chunks of the PNG file up to the pixel density
 * - density of a Retina display — returns the scale of this display
 * - otherwise on macOS — returns 1
 * - otherwise on Windows — returns the scale of the display
 */
export async function getPixelScale(url: string) {
  const defaultScale = IS_MAC ? 1 : window.devicePixelRatio;
  const data = new DataView(await (await fetch(url)).arrayBuffer());
  let offset = PNG_SIGNATURE_LENGTH;
  if (data.byteLength < offset || data.getUint32(0) !== 0x89504e47) {
    return defaultScale;
  }
  while (offset + CHUNK_OVERHEAD <= data.byteLength) {
    const length = data.getUint32(offset);
    const type = String.fromCharCode(
      ...new Uint8Array(data.buffer, offset + 4, 4),
    );
    if (type === "pHYs") {
      return data.getUint32(offset + 8) === RETINA_DENSITY
        ? RETINA_SCALE
        : defaultScale;
    }
    offset += length + CHUNK_OVERHEAD;
  }
  return defaultScale;
}

/** Loads an image. */
export async function loadImage(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}
