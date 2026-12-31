import { eq } from "drizzle-orm";
import {
  fail,
  type AiFailureReason,
  AI_FAILURE_REASONS,
} from "@/lib/ai/failures";
import { issuesResultOf } from "@/lib/issues/result";
import { issueSnapshotSchema } from "@/lib/issues/schema";
import { failureView } from "@/lib/review/run-status";
import type { RunStatusView } from "@/lib/review/schema";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { reviewRuns } from "@/server/db/schema";
import { withDetail } from "@/server/runs/detail";
import { isDeadRun, isLiveRun } from "@/server/runs/active-runs";
import type { Db } from "./store";

// The status of one run for the browser to poll (specs/007-ai-review-line-comments/research.md R2). A
// `running` row that no handle of this process owns is a run the restart killed: it is closed here as
// `interrupted`, so the panel never waits on it.

export async function readRunStatus(
  id: number,
  db: Db = getDb(),
  isLive: (id: number) => boolean = isLiveRun,
  at: Date = clockNow(),
): Promise<RunStatusView | null> {
  const [row] = await db
    .select()
    .from(reviewRuns)
    .where(eq(reviewRuns.id, id))
    .limit(1);
  if (!row) return null;
  let { status, failureReason } = row;
  if (status === "running" && isDeadRun(row, isLive)) {
    status = "failed";
    failureReason = "interrupted";
    await db
      .update(reviewRuns)
      .set({ status, failureReason, finishedAt: at })
      .where(eq(reviewRuns.id, id));
  }
  const known = (AI_FAILURE_REASONS as readonly string[]).includes(
    failureReason ?? "",
  );
  return {
    id: row.id,
    status: status as RunStatusView["status"],
    stage: row.stage,
    batch: row.batch,
    batches: row.batches,
    keptCount: row.findingsKept,
    dropped: row.dropped.map((d) => ({
      path: d.path,
      line: d.line,
      side: d.side === "LEFT" ? "LEFT" : "RIGHT",
      reason: d.reason,
    })),
    failure: failureReason
      ? withDetail(
          failureView(
            failureReason,
            known ? fail(failureReason as AiFailureReason).message : undefined,
          ),
          row.failureDetail,
        )
      : null,
    noRules: row.noRules,
    partialFiles: row.partialFiles,
    failedBatches: row.failedBatches,
    retryOf: row.retryOf,
    issues: snapshotOf(row.linkedIssues),
  };
}

/** The panel's view of a run's issues; an invalid stored value is the same as none (never fails the status). */
function snapshotOf(value: unknown): RunStatusView["issues"] {
  if (value === null || value === undefined) return null;
  const parsed = issueSnapshotSchema.safeParse(value);
  return parsed.success ? issuesResultOf(parsed.data) : null;
}
