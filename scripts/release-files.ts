/**
 * Prepares the files of a GitHub release.
 *
 * - clears the upload folder
 * - copies the disk image and the update archive under lowercase names
 * - writes the update manifest with the version, the address and the signature of the archive
 *
 * @see https://v2.tauri.app/plugin/updater/#static-json-file
 * @see https://bun.sh/docs/runtime/shell
 * @see https://bun.sh/docs/runtime/file-io
 */
import { $ } from "bun";
import { version } from "../package.json";

const BUNDLE_DIR = "src-tauri/target/release/bundle";
const UPLOAD_DIR = "src-tauri/target/release/upload";
const DOWNLOAD_URL =
  "https://github.com/rus-inozemtsev/sontsa-desktop/releases/download";

const diskImage = `${BUNDLE_DIR}/dmg/Sontsa_${version}_aarch64.dmg`;
const archive = `${BUNDLE_DIR}/macos/Sontsa.app.tar.gz`;
const releaseName = `sontsa_${version}_aarch64`;
const archiveName = `${releaseName}.app.tar.gz`;

await $`rm -rf ${UPLOAD_DIR} && mkdir -p ${UPLOAD_DIR}`;
await $`cp ${diskImage} ${UPLOAD_DIR}/${releaseName}.dmg`;
await $`cp ${archive} ${UPLOAD_DIR}/${archiveName}`;

const manifest = {
  version,
  platforms: {
    "darwin-aarch64": {
      signature: await Bun.file(`${archive}.sig`).text(),
      url: `${DOWNLOAD_URL}/v${version}/${archiveName}`,
    },
  },
};
await Bun.write(`${UPLOAD_DIR}/latest.json`, JSON.stringify(manifest, null, 2));
