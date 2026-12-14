import { and, asc, eq, sql } from "drizzle-orm";
import { stripControl } from "@/lib/pr/text";
import {
  DELETE_REASONS,
  MAX_COMMENT,
  type CommentSource,
  type DeleteReason,
  type DraftMode,
} from "@/lib/review/limits";
import type { DraftCommentView, DraftView } from "@/lib/review/schema";
import { getDb } from "@/server/db/client";
import { draftComments, reviewDrafts } from "@/server/db/schema";

// The database access of the review draft that every story shares (specs/007-ai-review-line-comments/
// data-model.md). One draft per PR, its comments, and version-checked updates: an update names the
// version it read, and no row updated means "changed somewhere else" (`conflict`). Every string that is
// stored passes `stripControl` and the limits of src/lib/review/limits.ts. Nothing here touches GitHub.

export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type StoreErrorCode =
  "conflict" | "not_found" | "read_only" | "invalid" | "head_moved";

/** Raised by the store; the actions turn it into a `ReviewActionResult` (never shown raw). */
export class ReviewStoreError extends Error {
  readonly code: StoreErrorCode;
  constructor(code: StoreErrorCode) {
    super(`review store: ${code}`);
    this.name = "ReviewStoreError";
    this.code = code;
  }
}

export type DraftRow = typeof reviewDrafts.$inferSelect;
export type CommentRow = typeof draftComments.$inferSelect;

export type PrIdentity = { owner: string; repo: string; number: number };

export type NewComment = {
  source: CommentSource;
  runId?: number | null;
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  startLine?: number | null;
  anchoredOid: string;
  severity?: DraftCommentView["severity"];
  ruleTitle?: string | null;
  ruleSetName?: string | null;
  explanation?: string;
  body: string;
  suggestion?: string | null;
  githubCommentId?: string | null;
  similarThreadId?: string | null;
};

const TOKENS = [/gh[pousr]_[A-Za-z0-9]{20,}/g, /github_pat_[A-Za-z0-9_]{20,}/g];

/**
 * Control characters removed and anything shaped like a GitHub token replaced by "[redacted]" (a draft,
 * a stored row and a page never hold one, spec SC-009); the text is otherwise kept exactly as typed or
 * as the AI wrote it.
 */
export const clean = (text: string) =>
  TOKENS.reduce(
    (out, pattern) => out.replace(pattern, "[redacted]"),
    stripControl(text),
  );

const cleanOrNull = (text: string | null | undefined) =>
  text === null || text === undefined ? null : clean(text);

export function isDeleteReason(value: unknown): value is DeleteReason {
  return (DELETE_REASONS as readonly unknown[]).includes(value);
}

/** Live facts that only the page knows, used to derive `stale` and `notAnchored` (research R5). */
export type LiveFacts = {
  headOid: string;
  isAnchored?: (c: {
    path: string;
    side: "LEFT" | "RIGHT";
    line: number;
    startLine: number | null;
  }) => boolean;
};

export function toCommentView(
  row: CommentRow,
  live?: LiveFacts,
): DraftCommentView {
  return {
    id: row.id,
    source: row.source as CommentSource,
    path: row.path,
    side: row.side as "LEFT" | "RIGHT",
    line: row.line,
    startLine: row.startLine,
    severity: (row.severity as DraftCommentView["severity"]) ?? null,
    rule: row.ruleTitle
      ? { title: row.ruleTitle, setName: row.ruleSetName ?? "" }
      : null,
    explanation: row.explanation,
    body: row.body,
    suggestion: row.suggestion,
    edited: row.edited,
    state: row.state as "active" | "deleted",
    deleteReason: (row.deleteReason as DeleteReason | null) ?? null,
    stale: live ? row.anchoredOid !== live.headOid : false,
    notAnchored:
      live?.isAnchored && row.state === "active"
        ? !live.isAnchored({
            path: row.path,
            side: row.side as "LEFT" | "RIGHT",
            line: row.line,
            startLine: row.startLine,
          })
        : false,
    githubFlag: (row.githubFlag as DraftCommentView["githubFlag"]) ?? null,
    similarThreadId: row.similarThreadId,
    version: row.version,
  };
}

export function toDraftView(
  row: DraftRow,
  comments: CommentRow[],
  live?: LiveFacts,
): DraftView {
  return {
    nodeId: row.nodeId,
    mode: row.mode as DraftMode,
    state: row.state as DraftView["state"],
    verdict: row.verdict as DraftView["verdict"],
    summary: row.summary,
    submitState: row.submitState as DraftView["submitState"],
    submittedUrl: row.submittedUrl,
    comments: comments.map((c) => toCommentView(c, live)),
    version: row.version,
  };
}

export async function getDraftRow(
  nodeId: string,
  db: Db | Tx = getDb(),
): Promise<DraftRow | null> {
  const [row] = await db
    .select()
    .from(reviewDrafts)
    .where(eq(reviewDrafts.nodeId, nodeId))
    .limit(1);
  return row ?? null;
}

export async function getCommentRows(
  nodeId: string,
  db: Db | Tx = getDb(),
): Promise<CommentRow[]> {
  return db
    .select()
    .from(draftComments)
    .where(eq(draftComments.nodeId, nodeId))
    .orderBy(asc(draftComments.id));
}

/** The draft of a PR with all its comments (deleted ones included), or null when there is none. */
export async function getDraft(
  nodeId: string,
  live?: LiveFacts,
  db: Db = getDb(),
): Promise<DraftView | null> {
  const row = await getDraftRow(nodeId, db);
  if (!row) return null;
  return toDraftView(row, await getCommentRows(nodeId, db), live);
}

/**
 * The open draft of a PR, created on first use. A `submitted` draft is a read-only record of the
 * review that went out, so it is replaced by a fresh one (its comments cascade; their outcomes were
 * already written). A draft kept read-only after its PR closed is never reused.
 */
export async function ensureDraft(
  nodeId: string,
  ref: PrIdentity,
  mode: DraftMode,
  db: Db = getDb(),
): Promise<DraftRow> {
  return db.transaction(async (tx) => {
    const existing = await getDraftRow(nodeId, tx);
    if (existing) {
      if (existing.state === "closed_readonly")
        throw new ReviewStoreError("read_only");
      if (existing.state === "open") {
        if (existing.mode !== mode) throw new ReviewStoreError("invalid");
        return existing;
      }
      await tx.delete(reviewDrafts).where(eq(reviewDrafts.nodeId, nodeId));
    }
    const [created] = await tx
      .insert(reviewDrafts)
      .values({
        nodeId,
        owner: ref.owner,
        repo: ref.repo,
        number: ref.number,
        mode,
      })
      .returning();
    return created;
  });
}

/** Only an `open` draft can be changed; anything else is `read_only`. */
export async function requireOpen(
  nodeId: string,
  db: Db | Tx = getDb(),
): Promise<DraftRow> {
  const row = await getDraftRow(nodeId, db);
  if (!row) throw new ReviewStoreError("not_found");
  if (row.state !== "open") throw new ReviewStoreError("read_only");
  return row;
}

export async function insertComments(
  nodeId: string,
  rows: NewComment[],
  db: Db | Tx = getDb(),
): Promise<CommentRow[]> {
  if (rows.length === 0) return [];
  const values = rows.map((row) => {
    const body = clean(row.body);
    if (body.trim() === "" || body.length > MAX_COMMENT)
      throw new ReviewStoreError("invalid");
    const suggestion = cleanOrNull(row.suggestion);
    return {
      nodeId,
      source: row.source,
      runId: row.runId ?? null,
      path: row.path,
      side: row.side,
      line: row.line,
      startLine: row.startLine ?? null,
      anchoredOid: row.anchoredOid,
      severity: row.severity ?? null,
      ruleTitle: cleanOrNull(row.ruleTitle),
      ruleSetName: cleanOrNull(row.ruleSetName),
      explanation: clean(row.explanation ?? ""),
      body,
      suggestion,
      // What the AI or GitHub gave, so "edited" can be told later; my own comments start unedited too.
      originalBody: body,
      originalSuggestion: suggestion,
      githubCommentId: row.githubCommentId ?? null,
      similarThreadId: row.similarThreadId ?? null,
    };
  });
  return db.insert(draftComments).values(values).returning();
}

/** Updates the draft row of `nodeId` if its version is still `expectedVersion`, and bumps it. */
export async function updateDraftVersioned(
  tx: Db | Tx,
  nodeId: string,
  expectedVersion: number,
  set: Partial<typeof reviewDrafts.$inferInsert>,
): Promise<DraftRow> {
  const [row] = await tx
    .update(reviewDrafts)
    .set({
      ...set,
      version: sql`${reviewDrafts.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(reviewDrafts.nodeId, nodeId),
        eq(reviewDrafts.version, expectedVersion),
      ),
    )
    .returning();
  if (!row) throw new ReviewStoreError("conflict");
  return row;
}

/** Updates one comment if its version is still `expectedVersion`, and bumps it. */
export async function updateCommentVersioned(
  tx: Db | Tx,
  id: number,
  expectedVersion: number,
  set: Partial<typeof draftComments.$inferInsert>,
): Promise<CommentRow> {
  const [row] = await tx
    .update(draftComments)
    .set({
      ...set,
      version: sql`${draftComments.version} + 1`,
      updatedAt: sql`now()`,
    })
    .where(
      and(eq(draftComments.id, id), eq(draftComments.version, expectedVersion)),
    )
    .returning();
  if (!row) {
    const [exists] = await tx
      .select({ id: draftComments.id })
      .from(draftComments)
      .where(eq(draftComments.id, id))
      .limit(1);
    throw new ReviewStoreError(exists ? "conflict" : "not_found");
  }
  return row;
}

export async function getCommentRow(
  id: number,
  db: Db | Tx = getDb(),
): Promise<CommentRow | null> {
  const [row] = await db
    .select()
    .from(draftComments)
    .where(eq(draftComments.id, id))
    .limit(1);
  return row ?? null;
}
