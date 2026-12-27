import { sql } from "drizzle-orm";
import type { PrRef } from "@/lib/pr/address";
import type { PrTarget } from "@/lib/ai/types";
import { discardWorktree } from "@/server/ai/worktree";
import { resolvePushes, resolveRuns } from "@/server/db/schema";
import { logSafe } from "@/server/log";
import { getSettings } from "@/server/settings/store";
import { deleteAllForPr, type Db } from "./store";
import { worktreePathFor, worktreeStateOf } from "./worktree-info";

// When a PR is seen merged or closed (D18, FR-026, FR-031): everything the resolve flow kept for it goes, and its
// worktree is removed when it holds nothing of mine that is not pushed. A worktree with changes is left where it
// is (never lose work); Discard worktree removes it after a warning. The activity log keeps its entries.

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
    await (deps.discard ?? discardWorktree)(
      folder,
      worktreePathFor(folder, target),
    );
  } catch (error) {
    logSafe("the worktree of an ended pull request was not removed", error);
  }
}
