/**
 * @see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat
 */
import type { Snapshot } from "@/snapshots";

/** Pictures of the same day with the name of the day. */
export type SnapshotGroup = { title: string; snapshots: Snapshot[] };

/** Returns the name of the day of a moment: today, yesterday or a date, with the year if it is not the current one. */
function getDayTitle(date: Date, now: Date) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) {
    return "Today";
  }
  if (date.toDateString() === yesterday.toDateString()) {
    return "Yesterday";
  }
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

/** Sorts pictures from the newest to the oldest. */
export function sortSnapshots(snapshots: Snapshot[]) {
  return [...snapshots].sort(
    (first, second) =>
      Date.parse(second.createdAt) - Date.parse(first.createdAt) ||
      second.id.localeCompare(first.id, "en", { numeric: true }),
  );
}

/** Joins sorted pictures of the same day into groups. */
export function groupByDay(snapshots: Snapshot[], now: Date) {
  const groups: SnapshotGroup[] = [];
  for (const snapshot of snapshots) {
    const title = getDayTitle(new Date(snapshot.createdAt), now);
    const last = groups[groups.length - 1];
    if (last?.title === title) {
      last.snapshots.push(snapshot);
    } else {
      groups.push({ title, snapshots: [snapshot] });
    }
  }
  return groups;
}
