/**
 * Starts the development server of the interface from the neighboring repository.
 *
 * - takes the address from the Tauri settings
 * - updates the open window when the code changes
 *
 * @see https://nextjs.org/docs/app/api-reference/cli/next#next-dev-options
 * @see https://v2.tauri.app/reference/config/#devurl
 */
import { $ } from "bun";
import { build } from "../src-tauri/tauri.conf.json";
import { WEB_DIR } from "./interface";

const { hostname, port } = new URL(build.devUrl);

await $`bun run dev:desktop --hostname ${hostname} --port ${port}`.cwd(WEB_DIR);
