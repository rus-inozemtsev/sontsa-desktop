/**
 * Builds the interface for the release.
 *
 * - installs the dependencies of the interface
 * - builds its static files in the neighboring repository
 * - clears the output folder
 * - copies the pages with their scripts, styles and fonts
 *
 * @see https://nextjs.org/docs/app/guides/static-exports
 * @see https://bun.sh/docs/runtime/shell
 */
import { join } from "node:path";
import { $ } from "bun";
import { WEB_DIR } from "./interface";

const OUTPUT_DIR = "dist";

await $`bun install --frozen-lockfile`.cwd(WEB_DIR);
await $`bun run build:desktop`.cwd(WEB_DIR);
await $`rm -rf ${OUTPUT_DIR} && mkdir ${OUTPUT_DIR}`;
for (const name of ["index.html", "capture.html", "_next"]) {
  await $`cp -R ${join(WEB_DIR, "desktop", name)} ${OUTPUT_DIR}`;
}
