import { eq } from "drizzle-orm";
import {
  RUN_STAGES,
  type ResolveRunStatus,
  type ResolveStage,
} from "@/lib/resolve/schema";
import { resolveFailureView, targetFailureText } from "@/lib/resolve/view";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { withDetail } from "@/server/runs/detail";
import { resolveRuns } from "@/server/db/schema";
import { isDeadRun, isLiveRun } from "@/server/runs/active-runs";
import { resolveKey } from "./run";
import type { Db } from "./store";

// The status of one resolve run for the browser to poll. A `running` row that no handle of this process owns is
// a run the restart killed: it is closed here as `interrupted`, so the panel never waits on it. Nothing from the
// model, GitHub or the machine is in the answer.

export async function readResolveStatus(
  id: number,
  db: Db = getDb(),
  isLive: (id: number) => boolean = (n) => isLiveRun(resolveKey(n)),
  at: Date = clockNow(),
): Promise<ResolveRunStatus | null> {
  const [row] = await db
    .select()
    .from(resolveRuns)
    .where(eq(resolveRuns.id, id))
    .limit(1);
  if (!row) return null;
  let { status, failureReason } = row;
  if (status === "running" && isDeadRun(row, isLive)) {
    status = "failed";
    failureReason = "interrupted";
    await db
      .update(resolveRuns)
      .set({ status, failureReason, finishedAt: at })
      .where(eq(resolveRuns.id, id));
  }
  const stage = (RUN_STAGES as readonly string[]).includes(row.stage)
    ? (row.stage as ResolveStage)
    : "finishing";
  return {
    id: row.id,
    status: status as ResolveRunStatus["status"],
    stage,
    keptCount: row.proposalsKept,
    failedCount: row.proposalsFailed,
    failed: row.failed.map((f) => ({
      ref: f.ref,
      reason: f.reason,
      message: targetFailureText(f.reason),
    })),
    failure: failureReason
      ? withDetail(resolveFailureView(failureReason), row.failureDetail)
      : null,
    noRules: row.noRules,
  };
}
