/**
 * Stops the release if the neighboring repositories, whose code becomes a part of the app, are not published.
 *
 * - checks that there are no uncommitted changes
 * - checks that the main branch is active and matches the one on GitHub
 *
 * @see https://bun.sh/docs/runtime/shell
 */
import { join } from "node:path";
import { $ } from "bun";

/** Repositories with the interface and the browser extension. */
const NAMES = ["sontsa", "sontsa-extension"];

for (const name of NAMES) {
  const git = $.cwd(join(import.meta.dir, "../..", name));
  const status = await git`git status --porcelain`.text();
  if (status) {
    throw new Error(`${name} has uncommitted changes`);
  }
  const branch = await git`git branch --show-current`.text();
  if (branch.trim() !== "main") {
    throw new Error(`${name} is not on the main branch`);
  }
  const commit = await git`git rev-parse HEAD`.text();
  const published = await git`git ls-remote origin refs/heads/main`.text();
  if (published.split("\t")[0] !== commit.trim()) {
    throw new Error(`The main branch of ${name} does not match GitHub`);
  }
}
