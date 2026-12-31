import { and, eq, lt, sql, isNotNull } from "drizzle-orm";
import type { ClosedDraftView } from "@/lib/review/closed-drafts";
import { CLOSED_DRAFT_DAYS } from "@/lib/review/limits";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import {
  draftComments,
  pullRequests,
  reviewDrafts,
  reviewRuns,
} from "@/server/db/schema";
import {
  fetchPrStates,
  getConfiguredClient,
  type GithubClient,
} from "@/server/github";
import { logSafe } from "@/server/log";
import { recordUnposted } from "./outcomes";
import { getCommentRows, type Db } from "./store";

// What happens to a draft when its PR ends (specs/007-ai-review-line-comments/research.md R11): a draft
// with unsent comments is kept read-only for 30 days from the first time the app saw the PR closed,
// one with nothing unsent goes with the rest of the PR's local data (D18). Drafts are not tied to the
// `pull_requests` table, whose rows are replaced by every fetch, so a hidden repository never loses
// a draft. `finding_outcomes` outlive the draft.

const DAY = 24 * 60 * 60 * 1000;

async function hasUnsent(db: Db, nodeId: string): Promise<boolean> {
  const rows = await db
    .select({ id: draftComments.id })
    .from(draftComments)
    .where(
      and(eq(draftComments.nodeId, nodeId), eq(draftComments.state, "active")),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * The PR of this draft is merged or closed. Returns what became of the draft: kept read-only, deleted,
 * or `none` when there was no draft (or it was already kept).
 */
export async function closeDraft(
  nodeId: string,
  at: Date = clockNow(),
  db: Db = getDb(),
): Promise<"kept" | "deleted" | "none"> {
  const [draft] = await db
    .select()
    .from(reviewDrafts)
    .where(eq(reviewDrafts.nodeId, nodeId))
    .limit(1);
  if (!draft) return "none";
  if (draft.state === "closed_readonly") return "none";
  if (draft.state === "open" && (await hasUnsent(db, nodeId))) {
    await db
      .update(reviewDrafts)
      .set({ state: "closed_readonly", closedAt: at, updatedAt: at })
      .where(eq(reviewDrafts.nodeId, nodeId));
    return "kept";
  }
  await db.delete(reviewDrafts).where(eq(reviewDrafts.nodeId, nodeId));
  return "deleted";
}

/** The same, for the page that found its PR ended: it knows the address, not always the node id. */
export async function closeDraftForRef(
  ref: { owner: string; repo: string; number: number },
  at: Date = clockNow(),
  db: Db = getDb(),
): Promise<"kept" | "deleted" | "none"> {
  const rows = await db
    .select({ nodeId: reviewDrafts.nodeId })
    .from(reviewDrafts)
    .where(
      and(
        sql`lower(${reviewDrafts.owner}) = ${ref.owner.toLowerCase()}`,
        sql`lower(${reviewDrafts.repo}) = ${ref.repo.toLowerCase()}`,
        eq(reviewDrafts.number, ref.number),
      ),
    );
  let result: "kept" | "deleted" | "none" = "none";
  for (const row of rows) {
    const one = await closeDraft(row.nodeId, at, db);
    if (one !== "none") result = one;
  }
  return result;
}

/**
 * After a fetch: open drafts with unsent comments whose PR is not in the lists just fetched are asked
 * about in one read-only query. A PR can leave the lists while open (a hidden repository), so absence
 * alone proves nothing. Errors are logged and never fail the fetch.
 */
export async function reconcileDrafts(
  client: GithubClient | null = getConfiguredClient(),
  at: Date = clockNow(),
  db: Db = getDb(),
  fetchStates: typeof fetchPrStates = fetchPrStates,
): Promise<number> {
  if (!client) return 0;
  try {
    const listed = db.select({ id: pullRequests.nodeId }).from(pullRequests);
    const open = await db
      .select({ nodeId: reviewDrafts.nodeId })
      .from(reviewDrafts)
      .where(
        and(
          eq(reviewDrafts.state, "open"),
          sql`${reviewDrafts.nodeId} not in ${listed}`,
        ),
      );
    const candidates: string[] = [];
    for (const row of open)
      if (await hasUnsent(db, row.nodeId)) candidates.push(row.nodeId);
    if (candidates.length === 0) return 0;
    const states = await fetchStates(client, candidates);
    let closed = 0;
    for (const [nodeId, state] of Object.entries(states)) {
      if (state === "open") continue;
      if ((await closeDraft(nodeId, at, db)) !== "none") closed += 1;
    }
    return closed;
  } catch (error) {
    logSafe("the drafts of ended pull requests could not be reconciled", error);
    return 0;
  }
}

/** Deletes the read-only drafts that have been closed for more than 30 days; their outcomes are kept. */
export async function purgeClosedDrafts(
  at: Date = clockNow(),
  db: Db = getDb(),
): Promise<number> {
  const cutoff = new Date(at.getTime() - CLOSED_DRAFT_DAYS * DAY);
  const old = await db
    .select()
    .from(reviewDrafts)
    .where(
      and(
        eq(reviewDrafts.state, "closed_readonly"),
        lt(reviewDrafts.closedAt, cutoff),
      ),
    );
  for (const draft of old) {
    await db.transaction(async (tx) => {
      await recordUnposted(tx, draft, await getCommentRows(draft.nodeId, tx));
      await tx
        .delete(reviewDrafts)
        .where(eq(reviewDrafts.nodeId, draft.nodeId));
    });
  }
  return old.length;
}

/**
 * The copy of Jira issues a run used (descriptions, comments) is not kept for good (REVIEW.md finding 12). The
 * row itself stays: the metrics and the rule statistics use it.
 */
export async function clearOldRunIssues(
  at: Date = clockNow(),
  db: Db = getDb(),
): Promise<void> {
  await db
    .update(reviewRuns)
    .set({ linkedIssues: null })
    .where(
      and(
        lt(
          reviewRuns.startedAt,
          new Date(at.getTime() - CLOSED_DRAFT_DAYS * DAY),
        ),
        isNotNull(reviewRuns.linkedIssues),
      ),
    );
}

/** The drafts kept read-only after their PR closed, newest first, with their unsent comments. */
export async function listClosedDrafts(
  at: Date = clockNow(),
  db: Db = getDb(),
): Promise<ClosedDraftView[]> {
  const drafts = await db
    .select()
    .from(reviewDrafts)
    .where(eq(reviewDrafts.state, "closed_readonly"))
    .orderBy(sql`${reviewDrafts.closedAt} desc`);
  const result: ClosedDraftView[] = [];
  for (const draft of drafts) {
    const closedAt = draft.closedAt ?? at;
    const left = Math.max(
      0,
      Math.ceil(
        (closedAt.getTime() + CLOSED_DRAFT_DAYS * DAY - at.getTime()) / DAY,
      ),
    );
    const comments = (await getCommentRows(draft.nodeId, db)).filter(
      (c) => c.state === "active",
    );
    result.push({
      nodeId: draft.nodeId,
      owner: draft.owner,
      repo: draft.repo,
      number: draft.number,
      closedAt: closedAt.toISOString(),
      daysLeft: left,
      comments: comments.map((c) => ({
        id: c.id,
        source: c.source as ClosedDraftView["comments"][number]["source"],
        path: c.path,
        line: c.line,
        side: c.side as "LEFT" | "RIGHT",
        body: c.body,
        suggestion: c.suggestion,
      })),
    });
  }
  return result;
}

/** How many drafts are kept read-only, for the link in the inbox. */
export async function countClosedDrafts(db: Db = getDb()): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(reviewDrafts)
    .where(eq(reviewDrafts.state, "closed_readonly"));
  return row?.n ?? 0;
}
