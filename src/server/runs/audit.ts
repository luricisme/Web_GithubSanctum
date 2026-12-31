import type { PrTarget, Worktree } from "@/lib/ai/types";
import { recordActivity } from "@/server/activity/record";

/** The log entries for what preparing a worktree did; review and resolve runs record the same ones. */
export async function recordWorktreePrepared(
  db: Parameters<typeof recordActivity>[0],
  source: string,
  target: PrTarget,
  worktree: Worktree,
  cloned: boolean,
): Promise<void> {
  const audit = {
    owner: target.owner,
    repo: target.repo,
    number: target.number,
    source,
  };
  if (cloned)
    await recordActivity(db, {
      ...audit,
      kind: "clone",
      what: "Cloned the repository into the repos folder",
      where: target.baseRepo,
      detail: { clonePath: worktree.clonePath },
    });
  if (worktree.outcome !== "reused")
    await recordActivity(db, {
      ...audit,
      kind: "worktree_prepared",
      what: `Prepared a worktree (${worktree.outcome})`,
      where: `${target.owner}/${target.repo}#${target.number}`,
      detail: {
        headOid: worktree.headOid,
        path: worktree.path,
        outcome: worktree.outcome,
      },
    });
}
