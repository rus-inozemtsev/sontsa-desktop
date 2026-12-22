/**
 * @see https://developer.mozilla.org/en-US/docs/Web/API/FormData
 */

/** Address of the API method that stores pictures. */
const UPLOAD_URL = "https://sontsa-api.plotno.by/files";

/** Address of the site page that shows a shared picture. */
const VIEW_URL = "https://sontsa.plotno.by/view";

/**
 * Uploads a PNG picture.
 *
 * - sends the picture to the API
 * - if the API rejects it — throws an error
 * - returns the address of the page with the picture
 */
export async function uploadPicture(picture: ArrayBuffer) {
  const body = new FormData();
  body.append("file", new Blob([picture], { type: "image/png" }), "sontsa.png");
  const response = await fetch(UPLOAD_URL, { method: "POST", body });
  if (!response.ok) {
    throw new Error(`The picture cannot be uploaded: ${response.status}`);
  }
  const { id }: { id: string } = await response.json();
  return `${VIEW_URL}/${id}`;
}
