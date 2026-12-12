import type { PrDetail } from "@/lib/pr/schema";

// "New since I last opened this PR" (research R1 and R2, FR-018 and FR-019). Pure functions: the
// inbox badge counts stored activity times later than the baseline, the PR page marks single items,
// and `nextOpenState` moves the baseline when I open a PR.

export type Activity = {
  comments: string[];
  reviews: string[];
  commits: string[];
};

export const EMPTY_ACTIVITY: Activity = {
  comments: [],
  reviews: [],
  commits: [],
};

export type NewCounts = { comments: number; reviews: number; commits: number };

export const NO_NEW: NewCounts = { comments: 0, reviews: 0, commits: 0 };

/** A count at this value is shown as "100+": GitHub is asked for the newest 100 of each kind. */
export const NEW_CAP = 100;

/** Openings less than this far apart belong to one visit: a reload keeps the markers (FR-019). */
export const VISIT_MINUTES = 30;

const toMs = (value: Date | string) =>
  value instanceof Date ? value.getTime() : Date.parse(value);

/** The times of `times` later than `after`, as a count capped at NEW_CAP. */
function countLater(times: readonly string[], after: number): number {
  let count = 0;
  for (const time of times) if (toMs(time) > after) count += 1;
  return Math.min(count, NEW_CAP);
}

/** Per kind, how many items by others came after the baseline; all zero before the first opening. */
export function countNew(
  activity: Activity,
  openedAt: Date | string | null | undefined,
): NewCounts {
  if (openedAt === null || openedAt === undefined) return { ...NO_NEW };
  const after = toMs(openedAt);
  if (Number.isNaN(after)) return { ...NO_NEW };
  return {
    comments: countLater(activity.comments, after),
    reviews: countLater(activity.reviews, after),
    commits: countLater(activity.commits, after),
  };
}

/**
 * Whether one item carries **New** inside the PR: made after `marksSince` by somebody else. A
 * ghost (a deleted account) counts as somebody else, and with no `marksSince` (first visit) nothing
 * is new.
 */
export function isNewItem(
  item: { author: string | null; at: string },
  marksSince: Date | string | null | undefined,
  viewerLogin: string,
): boolean {
  if (marksSince === null || marksSince === undefined) return false;
  const since = toMs(marksSince);
  const at = toMs(item.at);
  if (Number.isNaN(since) || Number.isNaN(at) || at <= since) return false;
  return (item.author ?? "ghost").toLowerCase() !== viewerLogin.toLowerCase();
}

export type OpenState = { openedAt: Date; marksSince: Date | null };

/**
 * The baseline after an opening. `loadedAt` is when the data on screen was fetched, so an item that
 * arrived between the fetch and this call is still new next time. The first opening marks nothing.
 * A later opening in the same visit (within VISIT_MINUTES) keeps `marksSince`; one after a longer
 * gap makes the previous baseline the new `marksSince`. A `loadedAt` earlier than the stored
 * baseline never moves it back.
 */
export function nextOpenState(
  previous: OpenState | null,
  loadedAt: Date,
): OpenState {
  if (!previous) return { openedAt: loadedAt, marksSince: null };
  const gap = loadedAt.getTime() - previous.openedAt.getTime();
  if (gap < 0) return previous;
  if (gap > VISIT_MINUTES * 60_000) {
    return { openedAt: loadedAt, marksSince: previous.openedAt };
  }
  return { openedAt: loadedAt, marksSince: previous.marksSince };
}

const word = (count: number, one: string, many: string) =>
  `${count >= NEW_CAP ? `${NEW_CAP}+` : count} ${count === 1 ? one : many}`;

/** "2 comments, 1 commit": the kinds that have a count, in words; empty when there is none. */
export function describeNew(counts: NewCounts): string {
  const parts: string[] = [];
  if (counts.comments > 0)
    parts.push(word(counts.comments, "comment", "comments"));
  if (counts.reviews > 0) parts.push(word(counts.reviews, "review", "reviews"));
  if (counts.commits > 0) parts.push(word(counts.commits, "commit", "commits"));
  return parts.join(", ");
}

export const hasNew = (counts: NewCounts) =>
  counts.comments + counts.reviews + counts.commits > 0;

/**
 * The ids of everything inside the PR that carries **New**: timeline entries and the comments of
 * review threads that came after `marksSince` from somebody else. A commit is judged by its author.
 */
export function newItemIds(
  detail: Pick<PrDetail, "timeline" | "threads" | "viewerLogin">,
  marksSince: Date | string | null | undefined,
): Set<string> {
  const ids = new Set<string>();
  if (marksSince === null || marksSince === undefined) return ids;
  const check = (id: string, author: string | null, at: string) => {
    if (isNewItem({ author, at }, marksSince, detail.viewerLogin)) ids.add(id);
  };
  for (const entry of detail.timeline) {
    if (entry.kind === "comment")
      check(entry.id, entry.author, entry.createdAt);
    else if (entry.kind === "review") {
      check(entry.id, entry.author, entry.submittedAt);
    } else check(entry.id, entry.author, entry.authoredAt);
  }
  for (const thread of detail.threads) {
    for (const comment of thread.comments) {
      check(comment.id, comment.author, comment.createdAt);
    }
  }
  return ids;
}
