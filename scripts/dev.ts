/**
 * Starts the development server of the interface.
 *
 * - takes the port from the Tauri settings and stops with an error if it is busy
 * - updates the open window when the code changes
 *
 * @see https://bun.sh/docs/bundler/fullstack
 * @see https://v2.tauri.app/reference/config/#devurl
 */
import index from "../index.html";
import { build } from "../src-tauri/tauri.conf.json";

const { hostname, port } = new URL(build.devUrl);

const server = Bun.serve({
  hostname,
  port,
  routes: { "/": index },
  development: true,
});

console.log(`The interface is available at ${server.url}`);
