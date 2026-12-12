import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fail, type AiFailure } from "@/lib/ai/failures";
import { PUSH_MS } from "@/lib/ai/limits";
import { checkPushTarget, classifyPushOutput } from "@/lib/ai/push-guard";
import { originUrlFromGitConfig, sameRepository } from "@/lib/ai/remote-url";
import type { PrTarget, PushAttempt, Worktree } from "@/lib/ai/types";
import { git } from "@/server/ai/git";
import { managedWorktreeClone, samePath } from "@/server/ai/worktree";
import { dirname } from "node:path";

// The only write to GitHub the integration can make: a normal push of the worktree's HEAD to the PR
// head branch of the PR's own repository. The command is a fixed template whose one variable, the
// branch, is validated first; there is no force, remote or refspec input, and nothing is retried.

const refused = (failure: AiFailure, target: PrTarget): PushAttempt => ({
  outcome: "failed",
  failure,
  branch: target.headRefName,
  repo: target.headRepo,
});

export async function pushHead(input: {
  worktree: Worktree;
  target: PrTarget;
}): Promise<PushAttempt> {
  const { worktree, target } = input;
  const checked = checkPushTarget(target);
  if (!checked.ok) return refused(checked.failure, target);
  const branch = checked.value.branch;

  // A worktree of this app: directly under <repos folder>/.sanctum-worktrees and registered with
  // the clone that owns it.
  const reposFolder = dirname(dirname(worktree.path));
  const owner = await managedWorktreeClone(reposFolder, worktree.path);
  if (!owner.ok)
    return refused(fail("push_refused", owner.failure.detail), target);
  if (!(await samePath(owner.value, worktree.clonePath)))
    return refused(
      fail("push_refused", "the worktree belongs to another clone"),
      target,
    );

  // The remote the push goes to is the origin of that clone, and it must be this PR's repository.
  let origin: string | null = null;
  try {
    origin = originUrlFromGitConfig(
      await readFile(join(owner.value, ".git", "config"), "utf8"),
    );
  } catch {
    origin = null;
  }
  if (origin === null || !sameRepository(origin, target.cloneUrl))
    return refused(
      fail(
        "push_refused",
        "the clone's origin is not this pull request's repository",
      ),
      target,
    );

  const pushed = await git(
    ["-C", worktree.path, "push", "--", "origin", `HEAD:refs/heads/${branch}`],
    { timeoutMs: PUSH_MS },
  );
  const failure = pushed.missing
    ? fail("internal", pushed.stderr)
    : pushed.timedOut
      ? fail("push_rejected", "the push did not finish in time")
      : classifyPushOutput(pushed.exitCode, pushed.stderr);
  if (failure !== null) return refused(failure, target);

  const head = await git(["-C", worktree.path, "rev-parse", "HEAD"]);
  if (!head.ok) return refused(fail("internal", head.stderr), target);
  return {
    outcome: "pushed",
    pushedOid: head.stdout.trim(),
    branch,
    repo: target.headRepo,
  };
}
