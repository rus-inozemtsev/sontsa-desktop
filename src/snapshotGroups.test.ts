/**
 * @see https://bun.sh/docs/test/writing-tests
 */
import { expect, test } from "bun:test";
import { groupByDay, sortSnapshots } from "@/snapshotGroups";
import type { Snapshot } from "@/snapshots";

/** Creates the description of a picture. */
function createSnapshot(id: string, date: Date): Snapshot {
  return {
    id,
    createdAt: date.toISOString(),
    link: null,
    isPinned: false,
    thumbnail: null,
  };
}

test("groups pictures by day from the newest to the oldest", () => {
  const now = new Date(2027, 0, 1, 12);
  const snapshots = sortSnapshots([
    createSnapshot("old", new Date(2026, 5, 3, 9)),
    createSnapshot("yesterday", new Date(2026, 11, 31, 23, 59)),
    createSnapshot("same-2", new Date(2027, 0, 1, 8)),
    createSnapshot("same-10", new Date(2027, 0, 1, 8)),
    createSnapshot("last", new Date(2027, 0, 1, 11)),
  ]);
  const groups = groupByDay(snapshots, now).map(({ title, snapshots }) => [
    title,
    snapshots.map(({ id }) => id),
  ]);
  expect(groups).toEqual([
    ["Today", ["last", "same-10", "same-2"]],
    ["Yesterday", ["yesterday"]],
    ["3 June 2026", ["old"]],
  ]);
});
