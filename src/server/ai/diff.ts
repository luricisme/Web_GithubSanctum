import { err, fail, ok, type Result } from "@/lib/ai/failures";
import { parseDiffAnchors, type Anchors } from "@/lib/ai/anchor";
import type { PrTarget, Worktree } from "@/lib/ai/types";
import { git } from "@/server/ai/git";

// The anchors of a pull request: what GitHub would accept as a review comment position. Read from the
// worktree's repository with a three-dot diff (the merge base to the head), the same range GitHub shows.

const DIFF_MS = 120_000;
const MAX_DIFF_CHARS = 32 * 1024 * 1024;

export async function computeAnchors(
  worktree: Pick<Worktree, "path">,
  target: Pick<PrTarget, "baseOid" | "headOid">,
): Promise<Result<Anchors>> {
  const result = await git(
    [
      "-c",
      "core.quotepath=false",
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--find-renames",
      "--unified=3",
      `${target.baseOid}...${target.headOid}`,
      "--",
    ],
    { cwd: worktree.path, timeoutMs: DIFF_MS, raw: true, keep: MAX_DIFF_CHARS },
  );
  if (result.missing) return err(fail("internal", result.stderr));
  if (!result.ok)
    return err(
      fail("internal", `git diff failed: ${result.stderr.slice(0, 300)}`),
    );
  return ok(parseDiffAnchors(result.stdout));
}
