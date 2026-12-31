import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { FixProposal } from "@/lib/ai/output-schema";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import type { Worktree } from "@/lib/ai/types";
import { git } from "@/server/ai/git";

// From a validated proposal to the git diff the user sees (specs/009-resolve-comments-flow/research.md R2).
// One proposal at a time against the clean head: the edited files are written in the worktree, `git diff`
// makes the text, and the files are put back, so the worktree is clean again after each proposal and the
// proposals never depend on one another. Everything here is a read of the repository plus a short, undone
// write inside the PR's own worktree; nothing is committed.

const DIFF_MS = 60_000;
const KEEP = 8 * 1024 * 1024;

/** Puts the worktree back to the head: tracked files restored, intent-to-add entries dropped, new files removed. */
async function restore(
  worktree: Pick<Worktree, "path">,
  changes: FixProposal["changes"],
): Promise<void> {
  const paths = changes.map((c) => c.path);
  await git(["reset", "-q", "--", ...paths], {
    cwd: worktree.path,
    timeoutMs: DIFF_MS,
  });
  const tracked = changes.filter((c) => !c.created).map((c) => c.path);
  if (tracked.length > 0)
    await git(["checkout", "--", ...tracked], {
      cwd: worktree.path,
      timeoutMs: DIFF_MS,
    });
  for (const change of changes.filter((c) => c.created))
    await rm(join(worktree.path, change.path), { force: true });
}

/** `git status --porcelain` is empty: nothing of mine or the run's is left in the worktree. */
export async function worktreeIsClean(
  worktree: Pick<Worktree, "path">,
): Promise<boolean> {
  const status = await git(
    ["status", "--porcelain=v1", "--untracked-files=all"],
    {
      cwd: worktree.path,
      timeoutMs: DIFF_MS,
      raw: true,
    },
  );
  return status.ok && status.stdout.trim() === "";
}

/** The diff text of one proposal, or a failure; the worktree is restored either way. */
export async function diffOfProposal(
  worktree: Pick<Worktree, "path">,
  proposal: FixProposal,
): Promise<Result<string>> {
  if (proposal.noChange || proposal.changes.length === 0) return ok("");
  const { changes } = proposal;
  try {
    for (const change of changes) {
      const target = join(worktree.path, change.path);
      if (change.created) await mkdir(dirname(target), { recursive: true });
      await writeFile(target, change.after, "utf8");
    }
    const created = changes.filter((c) => c.created).map((c) => c.path);
    if (created.length > 0)
      await git(["add", "-N", "--", ...created], {
        cwd: worktree.path,
        timeoutMs: DIFF_MS,
      });
    const diff = await git(
      [
        "-c",
        "core.quotepath=false",
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-renames",
        "HEAD",
        "--",
        ...changes.map((c) => c.path),
      ],
      { cwd: worktree.path, timeoutMs: DIFF_MS, raw: true, keep: KEEP },
    );
    if (!diff.ok) return err(fail("internal", `git diff: ${diff.stderr}`));
    return ok(diff.stdout);
  } catch (error) {
    return err(fail("internal", String(error)));
  } finally {
    await restore(worktree, changes);
  }
}

/**
 * The diffs of every proposal of a run. A proposal whose diff cannot be made fails on its own
 * (`patch_failed`); a worktree that is not clean afterwards fails the whole run (a leak must never be kept).
 */
export async function buildProposalDiffs(
  worktree: Pick<Worktree, "path">,
  proposals: FixProposal[],
): Promise<Result<{ ref: string; diff: string | null }[]>> {
  const out: { ref: string; diff: string | null }[] = [];
  // The diffs are made by writing and restoring files: never over changes that are already there.
  if (!(await worktreeIsClean(worktree)))
    return err(fail("review_modified_files", undefined, "worktree"));
  for (const proposal of proposals) {
    const made = await diffOfProposal(worktree, proposal);
    out.push({ ref: proposal.ref, diff: made.ok ? made.value : null });
    if (!(await worktreeIsClean(worktree)))
      return err(
        fail(
          "review_modified_files",
          "the worktree was not clean after building a diff",
          "worktree",
        ),
      );
  }
  return ok(out);
}
