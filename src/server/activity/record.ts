import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { activityEntries, findingOutcomes } from "@/server/db/schema";

// The local record of every write the review flow performs (constitution XI), and of what became of
// each AI finding (specs/007-ai-review-line-comments/data-model.md). Feature 010 adds the page that
// reads them. Neither table ever holds a token, a comment text or a path outside the repository.

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const TOKEN_LIKE = /gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}/;

export type ActivityKind =
  | "review_submitted"
  | "pending_review_deleted"
  | "worktree_prepared"
  | "clone"
  // Feature 009: the writes of the resolve flow.
  | "commit_pushed"
  | "thread_reply"
  | "thread_resolved"
  | "pr_comment"
  | "quick_check";

export type ActivityEntry = {
  kind: ActivityKind;
  owner: string;
  repo: string;
  number?: number | null;
  what: string;
  where: string;
  /** The run id and model, or `user`. */
  source: string;
  detail?: Record<string, unknown>;
  result?: string;
  at?: Date;
};

/** Throws when the entry would store something that looks like a credential. */
export async function recordActivity(
  db: Db | Tx,
  entry: ActivityEntry,
): Promise<void> {
  const text = JSON.stringify(entry);
  if (TOKEN_LIKE.test(text))
    throw new Error("a token-shaped string is not allowed in the activity log");
  await db.insert(activityEntries).values({
    kind: entry.kind,
    owner: entry.owner,
    repo: entry.repo,
    number: entry.number ?? null,
    what: entry.what,
    whereText: entry.where,
    source: entry.source,
    detail: entry.detail ?? {},
    result: entry.result ?? "ok",
    ...(entry.at ? { at: entry.at } : {}),
  });
}

export type FindingOutcomeInput = {
  runId?: number | null;
  commentId?: number | null;
  owner: string;
  repo: string;
  number: number;
  ruleTitle: string | null;
  ruleSetName: string | null;
  severity: string | null;
  outcome:
    "posted" | "deleted" | "dismissed" | "replaced" | "left_unposted" | "fixed";
  reason?: string | null;
  edited: boolean;
};

export async function recordFindingOutcome(
  db: Db | Tx,
  row: FindingOutcomeInput,
): Promise<void> {
  await db.insert(findingOutcomes).values({
    runId: row.runId ?? null,
    commentId: row.commentId ?? null,
    owner: row.owner,
    repo: row.repo,
    number: row.number,
    ruleTitle: row.ruleTitle,
    ruleSetName: row.ruleSetName,
    severity: row.severity,
    outcome: row.outcome,
    reason: row.reason ?? null,
    edited: row.edited,
  });
}

/** A restore removes the provisional `deleted` or `dismissed` row of that comment. */
export async function removeProvisionalOutcome(
  db: Db | Tx,
  commentId: number,
): Promise<void> {
  await db
    .delete(findingOutcomes)
    .where(eq(findingOutcomes.commentId, commentId));
}
