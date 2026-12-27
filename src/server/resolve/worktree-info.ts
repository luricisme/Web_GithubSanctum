import { stat } from "node:fs/promises";
import { join } from "node:path";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import type { PrTarget, Worktree } from "@/lib/ai/types";
import type { WorktreeState } from "@/lib/resolve/state";
import { git } from "@/server/ai/git";
import {
  isWorktreeDirty,
  managedWorktreeClone,
  worktreeFolderName,
  worktreesRoot,
} from "@/server/ai/worktree";

// Looking at the PR's worktree without preparing it: no fetch, no clone, no change (the apply step, the commit
// and the panel must not reach the network just to read a folder).

export const worktreePathFor = (reposFolder: string, target: PrTarget) =>
  join(worktreesRoot(reposFolder), worktreeFolderName(target));

/** The existing worktree of a PR as a `Worktree`, or null when there is none yet. */
export async function openWorktree(
  reposFolder: string,
  target: PrTarget,
): Promise<Result<Worktree> | null> {
  const path = worktreePathFor(reposFolder, target);
  try {
    if (!(await stat(path)).isDirectory()) return null;
  } catch {
    return null;
  }
  const clone = await managedWorktreeClone(reposFolder, path);
  if (!clone.ok) return err(clone.failure);
  const head = await git(["rev-parse", "HEAD"], { cwd: path });
  if (!head.ok) return err(fail("internal", head.stderr));
  return ok({
    path,
    clonePath: clone.value,
    target,
    headOid: head.stdout.trim(),
    outcome: "reused",
  });
}

export async function worktreeStateOf(
  reposFolder: string,
  target: PrTarget,
): Promise<WorktreeState> {
  const opened = await openWorktree(reposFolder, target);
  if (opened === null) return "none";
  if (!opened.ok) return "changed"; // not readable: nothing is run on it
  const status = await isWorktreeDirty(opened.value);
  return !status.ok || status.value.dirty ? "changed" : "clean";
}
