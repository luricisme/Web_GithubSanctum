import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { FixProposal } from "@/lib/ai/output-schema";
import type { ProposalView, TargetKind } from "@/lib/resolve/schema";
import { canTransition, type ProposalState } from "@/lib/resolve/state";
import { getDb } from "@/server/db/client";
import {
  resolveProposals,
  resolvePushes,
  resolveQuickChecks,
  resolveReplies,
  resolveRuns,
} from "@/server/db/schema";

// Database access of the resolve flow (specs/009-resolve-comments-flow/data-model.md). No credential and no
// comment text beyond what the proposal itself holds ever goes through here.

import { isDeadRun } from "@/server/runs/active-runs";
export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Exec = Db | Tx;

export type RunRow = typeof resolveRuns.$inferSelect;
export type ProposalRow = typeof resolveProposals.$inferSelect;
export type PushRow = typeof resolvePushes.$inferSelect;

// ---- runs --------------------------------------------------------------------------------------------------

export type NewRun = Pick<
  typeof resolveRuns.$inferInsert,
  | "nodeId"
  | "owner"
  | "repo"
  | "number"
  | "kind"
  | "model"
  | "ruleSetIds"
  | "noRules"
  | "instruction"
  | "headOid"
  | "baseOid"
  | "targetCount"
  | "startedAt"
  | "ownerPid"
  | "status"
>;

export async function insertRun(db: Exec, run: NewRun): Promise<RunRow> {
  const row = await insertRunIfIdle(db, run);
  if (!row) throw new Error("this pull request already has a running run");
  return row;
}

/** Undefined when another run of this PR is already `running`. */
export async function insertRunIfIdle(
  db: Exec,
  run: NewRun,
): Promise<RunRow | undefined> {
  const [row] = await db
    .insert(resolveRuns)
    .values(run)
    .onConflictDoNothing()
    .returning();
  return row;
}

export async function patchRun(
  db: Exec,
  id: number,
  set: Partial<typeof resolveRuns.$inferInsert>,
): Promise<void> {
  await db.update(resolveRuns).set(set).where(eq(resolveRuns.id, id));
}

export async function lastRun(
  db: Exec,
  nodeId: string,
): Promise<RunRow | null> {
  const [row] = await db
    .select()
    .from(resolveRuns)
    .where(eq(resolveRuns.nodeId, nodeId))
    .orderBy(desc(resolveRuns.id))
    .limit(1);
  return row ?? null;
}

export async function runningRunId(
  db: Exec,
  nodeId: string,
): Promise<number | null> {
  const [row] = await db
    .select({ id: resolveRuns.id })
    .from(resolveRuns)
    .where(
      and(eq(resolveRuns.nodeId, nodeId), eq(resolveRuns.status, "running")),
    )
    .limit(1);
  return row?.id ?? null;
}

/** A `running` row with no live handle in this process is a run the restart killed. */
export async function sweepInterrupted(
  db: Exec,
  nodeId: string,
  isLive: (id: number) => boolean,
  at: Date,
): Promise<void> {
  const rows = await db
    .select({ id: resolveRuns.id, ownerPid: resolveRuns.ownerPid })
    .from(resolveRuns)
    .where(
      and(eq(resolveRuns.nodeId, nodeId), eq(resolveRuns.status, "running")),
    );
  const dead = rows
    .filter((row) => isDeadRun(row, isLive))
    .map((row) => row.id);
  if (dead.length > 0)
    await db
      .update(resolveRuns)
      .set({ status: "failed", failureReason: "interrupted", finishedAt: at })
      .where(inArray(resolveRuns.id, dead));
}

// ---- proposals ---------------------------------------------------------------------------------------------

export type NewProposal = {
  proposal: FixProposal;
  targetKind: TargetKind;
  targetPath: string | null;
  targetLine: number | null;
  /** The git diff of the proposal's changes against the head; empty for a no-change answer. */
  diff: string;
  edits: unknown;
  regenOf?: number | null;
};

/**
 * Stores the proposals of a run. A live proposal of an earlier round for the same target is closed first
 * (`superseded`), so a target has one live proposal at a time (unique index).
 */
export async function insertProposals(
  db: Db,
  run: Pick<RunRow, "id" | "nodeId" | "headOid">,
  list: NewProposal[],
  at: Date,
): Promise<ProposalRow[]> {
  if (list.length === 0) return [];
  return db.transaction(async (tx) => {
    await tx
      .update(resolveProposals)
      .set({ state: "superseded", updatedAt: at })
      .where(
        and(
          eq(resolveProposals.nodeId, run.nodeId),
          inArray(
            resolveProposals.ref,
            list.map((p) => p.proposal.ref),
          ),
          ne(resolveProposals.state, "superseded"),
        ),
      );
    return tx
      .insert(resolveProposals)
      .values(
        list.map((p) => ({
          runId: run.id,
          nodeId: run.nodeId,
          ref: p.proposal.ref,
          targetKind: p.targetKind,
          targetPath: p.targetPath,
          targetLine: p.targetLine,
          noChange: p.proposal.noChange,
          explanation: p.proposal.explanation,
          reply: p.proposal.reply,
          edits: p.edits,
          diff: p.diff,
          regenOf: p.regenOf ?? null,
          headOid: run.headOid,
          createdAt: at,
          updatedAt: at,
        })),
      )
      .returning();
  });
}

export async function getProposal(
  db: Exec,
  id: number,
): Promise<ProposalRow | null> {
  const [row] = await db
    .select()
    .from(resolveProposals)
    .where(eq(resolveProposals.id, id));
  return row ?? null;
}

/** Every proposal of a PR that has not been replaced, oldest first. */
export async function liveProposals(
  db: Exec,
  nodeId: string,
): Promise<ProposalRow[]> {
  return db
    .select()
    .from(resolveProposals)
    .where(
      and(
        eq(resolveProposals.nodeId, nodeId),
        ne(resolveProposals.state, "superseded"),
      ),
    )
    .orderBy(resolveProposals.id);
}

export const asState = (row: Pick<ProposalRow, "state">) =>
  row.state as ProposalState;

/**
 * Moves one proposal to `to` when the state machine allows it from its current state. The update is
 * conditional on that state, so two clicks cannot both win. Returns the new row or null.
 */
export async function transition(
  db: Exec,
  id: number,
  to: ProposalState,
  extra: Partial<typeof resolveProposals.$inferInsert> = {},
  at: Date = new Date(),
): Promise<ProposalRow | null> {
  const current = await getProposal(db, id);
  if (!current || !canTransition(asState(current), to)) return null;
  const [row] = await db
    .update(resolveProposals)
    .set({ ...extra, state: to, updatedAt: at })
    .where(
      and(
        eq(resolveProposals.id, id),
        eq(resolveProposals.state, current.state),
      ),
    )
    .returning();
  return row ?? null;
}

export async function patchProposal(
  db: Exec,
  id: number,
  set: Partial<typeof resolveProposals.$inferInsert>,
  at: Date = new Date(),
): Promise<void> {
  await db
    .update(resolveProposals)
    .set({ ...set, updatedAt: at })
    .where(eq(resolveProposals.id, id));
}

/** Approval order is apply order: the next number after the highest in use for the PR. */
export async function nextApprovalSeq(
  db: Exec,
  nodeId: string,
): Promise<number> {
  const [row] = await db
    .select({
      n: sql<number>`coalesce(max(${resolveProposals.approvedSeq}), 0)::int`,
    })
    .from(resolveProposals)
    .where(eq(resolveProposals.nodeId, nodeId));
  return (row?.n ?? 0) + 1;
}

export const toView = (row: ProposalRow): ProposalView => ({
  id: row.id,
  ref: row.ref,
  targetKind: row.targetKind as TargetKind,
  path: row.targetPath,
  line: row.targetLine,
  state: asState(row),
  noChange: row.noChange,
  explanation: row.explanation,
  reply: row.reply,
  diff: row.diff,
  diffEdited: row.diffEdited,
  applyError: row.applyError,
  regenOf: row.regenOf,
  runId: row.runId,
  headOid: row.headOid,
});

// ---- pushes ------------------------------------------------------------------------------------------------

export type NewPush = Omit<typeof resolvePushes.$inferInsert, "id" | "at">;

export async function insertPush(
  db: Exec,
  push: NewPush,
  at: Date,
): Promise<PushRow> {
  const [row] = await db
    .insert(resolvePushes)
    .values({ ...push, at })
    .returning();
  return row;
}

export async function lastPush(
  db: Exec,
  nodeId: string,
): Promise<PushRow | null> {
  const [row] = await db
    .select()
    .from(resolvePushes)
    .where(
      and(
        eq(resolvePushes.nodeId, nodeId),
        eq(resolvePushes.outcome, "pushed"),
      ),
    )
    .orderBy(desc(resolvePushes.id))
    .limit(1);
  return row ?? null;
}

// ---- cleanup -----------------------------------------------------------------------------------------------

/** Everything the flow keeps for one PR (FR-031, D18): called when the PR is seen merged or closed. */
export async function deleteAllForPr(db: Exec, nodeId: string): Promise<void> {
  await db.delete(resolveReplies).where(eq(resolveReplies.nodeId, nodeId));
  await db.delete(resolveRuns).where(eq(resolveRuns.nodeId, nodeId)); // proposals cascade
  await db.delete(resolvePushes).where(eq(resolvePushes.nodeId, nodeId));
  await db
    .delete(resolveQuickChecks)
    .where(eq(resolveQuickChecks.nodeId, nodeId));
}
