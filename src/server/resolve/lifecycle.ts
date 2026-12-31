import { sql } from "drizzle-orm";
import type { PrRef } from "@/lib/pr/address";
import type { PrTarget } from "@/lib/ai/types";
import { git } from "@/server/ai/git";
import { discardWorktree } from "@/server/ai/worktree";
import {
  pullRequests,
  resolvePushes,
  resolveRuns,
  reviewRuns,
} from "@/server/db/schema";
import { fetchPrStates, type GithubClient } from "@/server/github";
import { logSafe } from "@/server/log";
import { getSettings } from "@/server/settings/store";
import { deleteAllForPr, type Db } from "./store";
import { worktreePathFor, worktreeStateOf } from "./worktree-info";

// When a PR is seen merged or closed (D18, FR-026, FR-031): everything the resolve flow kept for it goes, and its
// worktree is removed when it holds nothing of mine that is not pushed. A worktree with changes is left where it
// is (never lose work); Discard worktree removes it after a warning. The activity log keeps its entries.

/** A commit that waits to be pushed exists only in the worktree: it is work too. */
async function hasOwnCommit(
  folder: string,
  target: PrTarget,
  pushed: ReadonlySet<string>,
) {
  const head = await git(["rev-parse", "HEAD"], {
    cwd: worktreePathFor(folder, target),
  });
  if (head.ok && pushed.has(head.stdout)) return false;
  const contained = await git(
    ["merge-base", "--is-ancestor", "HEAD", `refs/sanctum/pr/${target.number}`],
    { cwd: worktreePathFor(folder, target) },
  );
  return !contained.ok;
}

export async function cleanupEndedPr(
  db: Db,
  ref: PrRef,
  deps: {
    reposFolder?: () => Promise<string | null>;
    discard?: typeof discardWorktree;
  } = {},
): Promise<void> {
  const where = (t: typeof resolveRuns | typeof resolvePushes) =>
    sql`lower(${t.owner}) = ${ref.owner.toLowerCase()} and lower(${t.repo}) = ${ref.repo.toLowerCase()} and ${t.number} = ${ref.number}`;
  const nodeIds = new Set<string>();
  for (const table of [resolveRuns, resolvePushes])
    for (const row of await db
      .select({ nodeId: table.nodeId })
      .from(table)
      .where(where(table)))
      nodeIds.add(row.nodeId);
  // Read before the rows go: the pull ref is not moved by a push.
  const pushed = new Set(
    (
      await db
        .select({
          oid: resolvePushes.commitOid,
          outcome: resolvePushes.outcome,
        })
        .from(resolvePushes)
        .where(where(resolvePushes))
    ).flatMap((row) => (row.outcome === "pushed" && row.oid ? [row.oid] : [])),
  );
  for (const nodeId of nodeIds) await deleteAllForPr(db, nodeId);

  try {
    const folder = await (deps.reposFolder?.() ??
      getSettings().then((s) => s.settings.reposFolder));
    if (!folder) return;
    const target = {
      owner: ref.owner,
      repo: ref.repo,
      number: ref.number,
    } as PrTarget;
    if ((await worktreeStateOf(folder, target)) !== "clean") return;
    if (await hasOwnCommit(folder, target, pushed)) return;
    await (deps.discard ?? discardWorktree)(
      folder,
      worktreePathFor(folder, target),
    );
  } catch (error) {
    logSafe("the worktree of an ended pull request was not removed", error);
  }
}

/**
 * After a fetch (REVIEW.md finding 10): a PR that left the lists and still has a worktree is asked about, and
 * cleaned up only when GitHub says it ended (a hidden repository also drops out of the lists).
 */
export async function cleanupEndedWorktrees(
  client: GithubClient,
  db: Db,
  deps: {
    reposFolder?: () => Promise<string | null>;
    fetchStates?: typeof fetchPrStates;
    cleanup?: typeof cleanupEndedPr;
  } = {},
): Promise<void> {
  try {
    const folder = await (deps.reposFolder?.() ??
      getSettings().then((s) => s.settings.reposFolder));
    if (!folder) return;
    const listed = db.select({ id: pullRequests.nodeId }).from(pullRequests);
    const candidates = new Map<string, PrRef>();
    for (const table of [reviewRuns, resolveRuns])
      for (const row of await db
        .selectDistinct({
          nodeId: table.nodeId,
          owner: table.owner,
          repo: table.repo,
          number: table.number,
        })
        .from(table)
        .where(sql`${table.nodeId} not in ${listed}`)) {
        const { nodeId, ...ref } = row;
        if ((await worktreeStateOf(folder, ref as PrTarget)) !== "none")
          candidates.set(nodeId, ref);
      }
    if (candidates.size === 0) return;
    const states = await (deps.fetchStates ?? fetchPrStates)(client, [
      ...candidates.keys(),
    ]);
    for (const [nodeId, state] of Object.entries(states)) {
      const ref = candidates.get(nodeId);
      if (ref && state !== "open")
        await (deps.cleanup ?? cleanupEndedPr)(db, ref, {
          reposFolder: async () => folder,
        });
    }
  } catch (error) {
    logSafe("the worktrees of ended pull requests were not removed", error);
  }
}
