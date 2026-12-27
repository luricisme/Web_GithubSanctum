import { fail } from "@/lib/ai/failures";
import type { Worktree } from "@/lib/ai/types";
import { git } from "@/server/ai/git";
import { discardWorktree, ensureWorktree } from "@/server/ai/worktree";
import { now as clockNow } from "@/server/clock";
import {
  applyApproved,
  backToProposals,
  combinedDiff,
  editDiff,
  type Combined,
} from "./apply";
import { commitAndPush, prepareCommit } from "./commit";
import type { OpsCtx, ResolveOps } from "./ops";
import { quickCheckView, runQuickCheck } from "./quick-check";
import { asState, liveProposals } from "./store";
import { openFolderInVsCode } from "./vscode";
import {
  openWorktree,
  worktreePathFor,
  worktreeStateOf,
} from "./worktree-info";

// The real operations: git against the PR's worktree in the repos folder.

const NO = { ok: false, code: "no_worktree" } as const;

async function open(c: OpsCtx): Promise<Worktree | null> {
  if (!c.reposFolder) return null;
  const opened = await openWorktree(c.reposFolder, c.target);
  return opened && opened.ok ? opened.value : null;
}

const appliedDiffs = async (c: OpsCtx) =>
  (await liveProposals(c.db, c.nodeId))
    .filter((p) => asState(p) === "applied")
    .map((p) => p.diff);

async function currentCombined(
  c: OpsCtx,
  worktree: Worktree,
): Promise<Combined> {
  const combined = await combinedDiff(worktree, await appliedDiffs(c));
  await git(["reset", "-q"], { cwd: worktree.path });
  return combined;
}

export const realOps: ResolveOps = {
  async worktreeState(c) {
    return c.reposFolder ? worktreeStateOf(c.reposFolder, c.target) : "none";
  },
  async applyApproved(c) {
    const worktree = await open(c);
    if (!worktree) return NO;
    const results = await applyApproved(c.db, c.nodeId, worktree, clockNow());
    return { ok: true, results, combined: await currentCombined(c, worktree) };
  },
  async backToProposals(c) {
    const worktree = await open(c);
    if (!worktree) return NO;
    const results = await backToProposals(c.db, c.nodeId, worktree, clockNow());
    return { ok: true, results, combined: await currentCombined(c, worktree) };
  },
  async combined(c) {
    const worktree = await open(c);
    return worktree ? currentCombined(c, worktree) : null;
  },
  async editDiff(c, proposal, diff) {
    const worktree = await open(c);
    if (!worktree)
      return {
        ok: false,
        code: "no_worktree",
        error: "There is no worktree yet.",
      };
    return editDiff(c.db, proposal, diff, worktree, clockNow());
  },
  async prepareCommit(c) {
    const worktree = await open(c);
    if (!worktree)
      return {
        ok: false,
        failure: { code: "no_worktree", message: "There is no worktree yet." },
      };
    return prepareCommit(c.db, c.nodeId, worktree, c.target);
  },
  async commitAndPush(c, message) {
    const worktree = await open(c);
    if (!worktree)
      return {
        ok: false,
        failure: { code: "no_worktree", message: "There is no worktree yet." },
      };
    return commitAndPush(
      c.db,
      { nodeId: c.nodeId, ref: c.ref, message },
      worktree,
      c.target,
    );
  },
  async quickCheck(c) {
    const worktree = await open(c);
    if (!worktree)
      return {
        ok: false,
        reason: "no_worktree",
        message: "There is no worktree yet.",
      };
    return runQuickCheck(
      c.db,
      {
        nodeId: c.nodeId,
        owner: c.ref.owner,
        repo: c.ref.repo,
        number: c.ref.number,
      },
      worktree,
    );
  },
  async quickCheckView(c, configured) {
    const worktree = await open(c);
    const fingerprint = worktree
      ? (await combinedDiff(worktree, [])).fingerprint
      : null;
    if (worktree) await git(["reset", "-q"], { cwd: worktree.path });
    return quickCheckView(c.db, c.nodeId, configured, fingerprint);
  },
  async openInVsCode(c) {
    if (!c.reposFolder)
      return {
        ok: false,
        path: "",
        reason: "prepare_failed",
        message: "Set the repos folder first.",
      };
    let worktree = await open(c);
    if (!worktree) {
      const made = await ensureWorktree(c.reposFolder, c.target);
      if (!made.ok)
        return {
          ok: false,
          path: "",
          reason: "prepare_failed",
          message: made.failure.message,
        };
      worktree = made.value;
    }
    return openFolderInVsCode(worktree.path);
  },
  async discard(c, confirmLoss) {
    if (!c.reposFolder)
      return {
        ok: false,
        code: "no_worktree",
        message: "There is no worktree.",
      };
    const state = await worktreeStateOf(c.reposFolder, c.target);
    if (state === "none")
      return {
        ok: false,
        code: "no_worktree",
        message: "There is no worktree.",
      };
    if (state === "changed" && !confirmLoss)
      return {
        ok: false,
        code: "has_changes",
        message:
          "The worktree holds changes that are not pushed. Confirm to discard them.",
      };
    const removed = await discardWorktree(
      c.reposFolder,
      worktreePathFor(c.reposFolder, c.target),
    );
    return removed.ok
      ? { ok: true }
      : { ok: false, code: "failed", message: removed.failure.message };
  },
  async refresh(c) {
    if (!c.reposFolder)
      return {
        ok: false,
        code: "failed",
        message: fail("repos_folder_unset").message,
      };
    if ((await worktreeStateOf(c.reposFolder, c.target)) === "changed")
      return {
        ok: false,
        code: "worktree_changed",
        message: "Push or discard the changes in the worktree first.",
      };
    const made = await ensureWorktree(c.reposFolder, c.target);
    return made.ok
      ? { ok: true }
      : { ok: false, code: "failed", message: made.failure.message };
  },
  async pullReminder(c, branch) {
    const worktree = await open(c);
    if (!worktree) return false;
    const current = await git(["branch", "--show-current"], {
      cwd: worktree.clonePath,
    });
    return current.ok && current.stdout.trim() === branch;
  },
};
