import { countNew, EMPTY_ACTIVITY, type Activity } from "@/lib/pr/new-items";
import { formatExactDate, formatRelative, minutesBetween } from "./format";
import type { InboxRow } from "./schema";

// One stored pull request to one row of the inbox (data-model.md "View models"): labels from the
// stored flags, times worded from the injected clock, never from the machine's own.

export type StoredPrLike = {
  list: string;
  nodeId: string;
  reviewReason: string | null;
  owner: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  authorLogin: string;
  headRef: string;
  baseRef: string;
  isDraft: boolean;
  ciState: string;
  reviewState: string;
  unresolvedThreads: number;
  changedFiles: number;
  additions: number;
  deletions: number;
  updatedAt: Date;
  // Times of comments, reviews and commits by others, stored with the row (feature 004).
  activity?: Activity;
};

// `openedAt` is the baseline of the last opening of this PR; with none, nothing is new.
export function toInboxRow(
  pr: StoredPrLike,
  now: Date,
  openedAt: Date | null = null,
): InboxRow {
  const changed = pr.reviewReason === "reviewed_changed";
  const offset = minutesBetween(pr.updatedAt, now);
  return {
    id: `${pr.list}:${pr.nodeId}`,
    tab: pr.list === "review" ? "review" : "mine",
    title: pr.title,
    number: pr.number,
    repository: { owner: pr.owner, name: pr.repo },
    author: { login: pr.authorLogin },
    branch: { head: pr.headRef, base: pr.baseRef },
    isDraft: pr.isDraft,
    ci: pr.ciState as InboxRow["ci"],
    review: pr.reviewState as InboxRow["review"],
    labels: [
      ...(pr.isDraft ? (["draft"] as const) : []),
      ...(changed ? (["changed_since_my_review"] as const) : []),
    ],
    unresolvedThreads: pr.unresolvedThreads,
    changedFiles: pr.changedFiles,
    additions: pr.additions,
    deletions: pr.deletions,
    updatedOffsetMinutes: offset,
    newActivity: countNew(pr.activity ?? EMPTY_ACTIVITY, openedAt),
    url: pr.url,
    updatedAt: pr.updatedAt.toISOString(),
    updatedLabel: formatRelative(offset),
    updatedExact: formatExactDate(pr.updatedAt),
    reviewReason: changed
      ? "reviewed_changed"
      : pr.reviewReason === "requested"
        ? "requested"
        : null,
  };
}
