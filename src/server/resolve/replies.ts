import { and, eq, inArray, sql } from "drizzle-orm";
import type { PrRef } from "@/lib/pr/address";
import type { ReviewThread, TimelineEntry } from "@/lib/pr/schema";
import type { ReplyView } from "@/lib/resolve/actions";
import {
  draftChangeReply,
  draftNoChangeReply,
  quoteForGeneralReply,
} from "@/lib/resolve/draft-text";
import { canReply } from "@/lib/resolve/state";
import { now as clockNow } from "@/server/clock";
import { prDoneItems, resolveReplies } from "@/server/db/schema";
import {
  addPrComment,
  fetchPrDetail,
  getConfiguredClient,
  GithubError,
  replyToThread,
  resolveThread,
  type PrDetailResult,
} from "@/server/github";
import { recordActivity } from "@/server/review/activity";
import { logSafe } from "@/server/log";
import {
  asState,
  liveProposals,
  type Db,
  type ProposalRow,
  type PushRow,
} from "./store";

// The reply ledger (specs/009-resolve-comments-flow/contracts/github-writes.md): one row per reply and resolve,
// so nothing is ever sent twice. A row goes `draft` -> `sending` -> `sent` in a statement that only one caller
// can win; an outcome that is not known is settled by reading GitHub before another send.

export type ReplyRow = typeof resolveReplies.$inferSelect;

export type ReplyDeps = {
  now: () => Date;
  replyToThread: (
    threadId: string,
    body: string,
  ) => Promise<{ commentId: string }>;
  resolveThread: (threadId: string) => Promise<void>;
  addPrComment: (
    prNodeId: string,
    body: string,
  ) => Promise<{ commentId: string }>;
  fetchDetail: (ref: PrRef) => Promise<PrDetailResult>;
};

export function realReplyDeps(): ReplyDeps {
  const client = () => {
    const c = getConfiguredClient();
    if (!c) throw new GithubError("token_rejected");
    return c;
  };
  return {
    now: clockNow,
    replyToThread: (threadId, body) =>
      replyToThread(client(), { threadId, body }),
    resolveThread: async (threadId) =>
      void (await resolveThread(client(), { threadId })),
    addPrComment: (prNodeId, body) =>
      addPrComment(client(), { prNodeId, body }),
    fetchDetail: (ref) => fetchPrDetail(client(), ref),
  };
}

export const replyView = (
  row: ReplyRow,
  p: ProposalRow | undefined,
): ReplyView => ({
  id: row.id,
  targetKind: row.targetKind as ReplyView["targetKind"],
  targetId: row.targetId,
  proposalId: row.proposalId,
  path: p?.targetPath ?? null,
  line: p?.targetLine ?? null,
  noChange: p?.noChange ?? false,
  body: row.body,
  alsoResolve: row.alsoResolve,
  state: row.state as ReplyView["state"],
  resolveState: row.resolveState as ReplyView["resolveState"],
  error: row.error,
  pushId: row.pushId,
});

export async function listReplies(
  db: Db,
  nodeId: string,
): Promise<ReplyView[]> {
  const rows = await db
    .select()
    .from(resolveReplies)
    .where(eq(resolveReplies.nodeId, nodeId))
    .orderBy(resolveReplies.id);
  if (rows.length === 0) return [];
  const proposals = new Map(
    (await liveProposals(db, nodeId)).map((p) => [p.id, p]),
  );
  return rows.map((r) =>
    replyView(r, r.proposalId ? proposals.get(r.proposalId) : undefined),
  );
}

/** The comments a general reply may quote, by id, read from the PR now. */
export type Originals = Map<string, { author: string; body: string }>;

export function originalsOf(timeline: TimelineEntry[]): Originals {
  return new Map(
    timeline.flatMap((e) =>
      e.kind === "commit"
        ? []
        : [[e.id, { author: e.author, body: e.body }] as const],
    ),
  );
}

/**
 * Creates the reply drafts for the proposals I handled and that have none yet: a change after its push (with
 * the link to the commit), a no-change answer at any time. Existing rows are left as they are, so an edited
 * draft is never overwritten. Findings get no reply.
 */
export async function prepareReplies(
  db: Db,
  input: {
    nodeId: string;
    alsoResolveDefault: boolean;
    pushes: Map<number, PushRow>;
    originals: Originals;
    commitUrl: (oid: string) => string | null;
  },
  at: Date,
): Promise<ReplyView[]> {
  const proposals = (await liveProposals(db, input.nodeId)).filter(
    (p) =>
      p.targetKind !== "finding" &&
      canReply({ state: asState(p), noChange: p.noChange }),
  );
  const existing = await db
    .select()
    .from(resolveReplies)
    .where(eq(resolveReplies.nodeId, input.nodeId));
  for (const p of proposals) {
    const push = p.pushId ? input.pushes.get(p.pushId) : undefined;
    const targetId = p.ref.slice(p.ref.indexOf(":") + 1);
    const pushId = p.noChange ? null : (p.pushId ?? null);
    if (
      existing.some(
        (r) => r.targetId === targetId && (r.pushId ?? 0) === (pushId ?? 0),
      )
    )
      continue;
    const text = p.noChange
      ? draftNoChangeReply(p.reply)
      : draftChangeReply(p.reply, {
          sha: push?.commitOid ?? "",
          url: push?.commitOid ? input.commitUrl(push.commitOid) : null,
        });
    const general = p.targetKind === "general";
    const original = input.originals.get(targetId);
    const body = general
      ? quoteForGeneralReply(
          original?.body ?? "",
          original?.author ?? null,
          text,
        )
      : text;
    await db
      .insert(resolveReplies)
      .values({
        nodeId: input.nodeId,
        proposalId: p.id,
        pushId,
        targetKind: general ? "general" : "thread",
        targetId,
        body,
        // A reply that only explains why nothing changed is never pre-ticked (clarification 4).
        alsoResolve: !general && !p.noChange && input.alsoResolveDefault,
        updatedAt: at,
      })
      .onConflictDoNothing();
  }
  return listReplies(db, input.nodeId);
}

/** Saves an edit of a draft: its text, the also-resolve tick, or skipping it. Only drafts and failed rows. */
export async function saveReplyDraft(
  db: Db,
  nodeId: string,
  input: {
    replyId: number;
    body?: string;
    alsoResolve?: boolean;
    skip?: boolean;
  },
  at: Date,
): Promise<boolean> {
  const set: Partial<typeof resolveReplies.$inferInsert> = { updatedAt: at };
  if (input.body !== undefined) {
    if (input.body.trim() === "") return false;
    set.body = input.body;
  }
  if (input.alsoResolve !== undefined) set.alsoResolve = input.alsoResolve;
  if (input.skip !== undefined) set.state = input.skip ? "skipped" : "draft";
  const updated = await db
    .update(resolveReplies)
    .set(set)
    .where(
      and(
        eq(resolveReplies.id, input.replyId),
        eq(resolveReplies.nodeId, nodeId),
        inArray(resolveReplies.state, ["draft", "failed", "skipped"]),
      ),
    )
    .returning({ id: resolveReplies.id });
  return updated.length > 0;
}

const GUARD_MS = 2 * 60_000;

/** Is a comment of mine with exactly this text already on the thread (or the conversation)? */
function alreadyPosted(
  detail: Extract<PrDetailResult, { kind: "open" }>["detail"],
  row: ReplyRow,
): { commentId: string } | null {
  const since = (row.sendingAt?.getTime() ?? 0) - GUARD_MS;
  const mine = detail.viewerLogin.toLowerCase();
  const same = (c: { author: string; body: string; createdAt: string }) =>
    c.author.toLowerCase() === mine &&
    c.body.trim() === row.body.trim() &&
    Date.parse(c.createdAt) >= since;
  if (row.targetKind === "thread") {
    const thread: ReviewThread | undefined = detail.threads.find(
      (t) => t.id === row.targetId,
    );
    const found = thread?.comments.find(same);
    return found ? { commentId: found.id } : null;
  }
  const found = detail.timeline.find((e) => e.kind === "comment" && same(e));
  return found ? { commentId: found.id } : null;
}

async function markSent(
  db: Db,
  row: ReplyRow,
  commentId: string,
  ref: PrRef,
  source: string,
  at: Date,
) {
  await db.transaction(async (tx) => {
    await tx
      .update(resolveReplies)
      .set({
        state: "sent",
        githubCommentId: commentId,
        sentAt: at,
        error: null,
        updatedAt: at,
        resolveState:
          row.targetKind === "thread" && row.alsoResolve
            ? "pending"
            : row.resolveState,
      })
      .where(eq(resolveReplies.id, row.id));
    if (row.targetKind === "general")
      await tx
        .insert(prDoneItems)
        .values({ nodeId: row.nodeId, itemId: row.targetId, doneAt: at })
        .onConflictDoNothing();
    await recordActivity(tx, {
      kind: row.targetKind === "thread" ? "thread_reply" : "pr_comment",
      owner: ref.owner,
      repo: ref.repo,
      number: ref.number,
      what:
        row.targetKind === "thread"
          ? "Replied on a review thread"
          : "Posted a PR comment",
      where: `${ref.owner}/${ref.repo}#${ref.number}`,
      source,
      detail: { target: row.targetId, commentId, length: row.body.length },
      at,
    });
  });
}

const codeOf = (error: unknown): string =>
  error instanceof GithubError ? error.code : "unknown";

/** Settles rows that were `sending` when the app stopped or the answer was lost, by reading GitHub. */
export async function settleSending(
  db: Db,
  nodeId: string,
  ref: PrRef,
  deps: ReplyDeps,
): Promise<void> {
  const rows = await db
    .select()
    .from(resolveReplies)
    .where(
      and(
        eq(resolveReplies.nodeId, nodeId),
        eq(resolveReplies.state, "sending"),
      ),
    );
  if (rows.length === 0) return;
  let detail: PrDetailResult;
  try {
    detail = await deps.fetchDetail(ref);
  } catch {
    return; // GitHub is not reachable: it stays `sending` and the dialog says it is not known
  }
  if (detail.kind !== "open") return;
  for (const row of rows) {
    const found = alreadyPosted(detail.detail, row);
    if (found)
      await markSent(
        db,
        row,
        found.commentId,
        ref,
        "settled after an unknown outcome",
        deps.now(),
      );
    else
      await db
        .update(resolveReplies)
        .set({
          state: "draft",
          error: "outcome_unknown",
          updatedAt: deps.now(),
        })
        .where(eq(resolveReplies.id, row.id));
  }
}

export type SendResult = {
  id: number;
  state: ReplyView["state"];
  resolveState: ReplyView["resolveState"];
  error: string | null;
};

/** Sends exactly the rows named, in order. Each reply and each resolve succeeds or fails on its own. */
export async function sendReplies(
  db: Db,
  input: {
    nodeId: string;
    ref: PrRef;
    prNodeId: string;
    ids: number[];
    source: string;
  },
  deps: ReplyDeps = realReplyDeps(),
): Promise<SendResult[]> {
  await settleSending(db, input.nodeId, input.ref, deps);
  let threadsResolved = new Set<string>();
  try {
    const detail = await deps.fetchDetail(input.ref);
    if (detail.kind === "open")
      threadsResolved = new Set(
        detail.detail.threads.filter((t) => t.isResolved).map((t) => t.id),
      );
  } catch {
    // unknown: a resolve is idempotent on GitHub, so it is still sent
  }
  const results: SendResult[] = [];
  const read = async (id: number) =>
    (
      await db.select().from(resolveReplies).where(eq(resolveReplies.id, id))
    )[0];
  const summary = (row: ReplyRow): SendResult => ({
    id: row.id,
    state: row.state as SendResult["state"],
    resolveState: row.resolveState as SendResult["resolveState"],
    error: row.error,
  });
  for (const id of input.ids) {
    const at = deps.now();
    // Only one caller can take a row from draft/failed to sending.
    const [claimed] = await db
      .update(resolveReplies)
      .set({ state: "sending", sendingAt: at, error: null, updatedAt: at })
      .where(
        and(
          eq(resolveReplies.id, id),
          eq(resolveReplies.nodeId, input.nodeId),
          inArray(resolveReplies.state, ["draft", "failed"]),
        ),
      )
      .returning();
    if (!claimed) {
      // A reply that went out but whose resolve did not may retry the resolve only.
      const current = await read(id);
      if (
        current?.nodeId === input.nodeId &&
        current.state === "sent" &&
        ["pending", "failed"].includes(current.resolveState)
      ) {
        await resolveOnly(db, current, threadsResolved, deps, input.ref);
        results.push(summary(await read(id)));
      }
      continue;
    }
    try {
      const posted =
        claimed.targetKind === "thread"
          ? await deps.replyToThread(claimed.targetId, claimed.body)
          : await deps.addPrComment(input.prNodeId, claimed.body);
      await markSent(
        db,
        claimed,
        posted.commentId,
        input.ref,
        input.source,
        deps.now(),
      );
    } catch (error) {
      const code = codeOf(error);
      if (code === "outcome_unknown") {
        await settleSending(db, input.nodeId, input.ref, deps);
      } else {
        logSafe("a reply could not be posted", error);
        await db
          .update(resolveReplies)
          .set({ state: "failed", error: code, updatedAt: deps.now() })
          .where(eq(resolveReplies.id, id));
      }
    }
    let row = await read(id);
    if (
      row.state === "sent" &&
      row.targetKind === "thread" &&
      row.resolveState === "pending"
    ) {
      await resolveOnly(db, row, threadsResolved, deps, input.ref);
      row = await read(id);
    }
    results.push(summary(row));
  }
  return results;
}

async function resolveOnly(
  db: Db,
  row: ReplyRow,
  alreadyResolved: Set<string>,
  deps: ReplyDeps,
  ref?: PrRef,
): Promise<SendResult> {
  const at = deps.now();
  const set = async (resolveState: string, error: string | null) =>
    db
      .update(resolveReplies)
      .set({ resolveState, error, updatedAt: at })
      .where(eq(resolveReplies.id, row.id));
  if (alreadyResolved.has(row.targetId)) {
    await set("skipped", null);
    return { id: row.id, state: "sent", resolveState: "skipped", error: null };
  }
  try {
    await deps.resolveThread(row.targetId);
    await set("done", null);
    if (ref)
      await recordActivity(db, {
        kind: "thread_resolved",
        owner: ref.owner,
        repo: ref.repo,
        number: ref.number,
        what: "Resolved a review thread",
        where: `${ref.owner}/${ref.repo}#${ref.number}`,
        source: `reply ${row.id}`,
        detail: { thread: row.targetId },
        at,
      });
    return { id: row.id, state: "sent", resolveState: "done", error: null };
  } catch (error) {
    const code = codeOf(error);
    await set("failed", code);
    return { id: row.id, state: "sent", resolveState: "failed", error: code };
  }
}

/** Replies of a PR that still need an action: drafts, failures, and replies whose resolve is pending. */
export const openReplyCount = async (db: Db, nodeId: string) => {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(resolveReplies)
    .where(
      and(
        eq(resolveReplies.nodeId, nodeId),
        sql`(${resolveReplies.state} in ('draft','failed','sending') or ${resolveReplies.resolveState} in ('pending','failed'))`,
      ),
    );
  return row?.n ?? 0;
};
