/**
 * Builds the interface for the release.
 *
 * - clears the output folder
 * - bundles the page with its styles and fonts
 *
 * @see https://bun.sh/docs/bundler
 * @see https://bun.sh/docs/bundler/html-static
 */
import { $ } from "bun";
import tailwind from "bun-plugin-tailwind";

const OUTPUT_DIR = "dist";

await $`rm -rf ${OUTPUT_DIR}`;
await Bun.build({
  entrypoints: ["index.html"],
  outdir: OUTPUT_DIR,
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [tailwind],
});
