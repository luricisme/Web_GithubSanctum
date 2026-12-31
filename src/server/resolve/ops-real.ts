import { fail } from "@/lib/ai/failures";
import type { Worktree } from "@/lib/ai/types";
import { git } from "@/server/ai/git";
import { withWorktreeLock } from "@/server/ai/run-lock";
import { discardWorktree, ensureWorktree } from "@/server/ai/worktree";
import { now as clockNow } from "@/server/clock";
import { logSafe } from "@/server/log";
import {
  isLiveRun,
  registerRun,
  unregisterRun,
} from "@/server/runs/active-runs";
import {
  applyApproved,
  backToProposals,
  combinedDiff,
  editDiff,
  type Combined,
} from "./apply";
import { commitAndPush, prepareCommit } from "./commit";
import type { OpsCtx, ResolveOps } from "./ops";
import { quickCheckView, startQuickCheck } from "./quick-check";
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

const currentCombined = async (
  c: OpsCtx,
  worktree: Worktree,
): Promise<Combined> => combinedDiff(worktree, await appliedDiffs(c));

const checkKey = (c: OpsCtx) => `check:${c.nodeId}`;

export const realOps: ResolveOps = {
  async worktreeState(c) {
    return c.reposFolder ? worktreeStateOf(c.reposFolder, c.target) : "none";
  },
  async applyApproved(c) {
    const worktree = await open(c);
    if (!worktree) return NO;
    return withWorktreeLock(worktree.path, "apply", async () => {
      const results = await applyApproved(c.db, c.nodeId, worktree, clockNow());
      const combined = await currentCombined(c, worktree);
      return { ok: true, results, combined };
    });
  },
  async backToProposals(c) {
    const worktree = await open(c);
    if (!worktree) return NO;
    return withWorktreeLock(worktree.path, "apply", async () => {
      const results = await backToProposals(
        c.db,
        c.nodeId,
        worktree,
        clockNow(),
      );
      const combined = await currentCombined(c, worktree);
      return { ok: true, results, combined };
    });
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
    return withWorktreeLock(worktree.path, "edit", () =>
      editDiff(c.db, proposal, diff, worktree, clockNow()),
    );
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
  async commitAndPush(c, message, fingerprint) {
    const worktree = await open(c);
    if (!worktree)
      return {
        ok: false,
        failure: { code: "no_worktree", message: "There is no worktree yet." },
      };
    return commitAndPush(
      c.db,
      { nodeId: c.nodeId, ref: c.ref, message, fingerprint },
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
    const started = await startQuickCheck(
      c.db,
      {
        nodeId: c.nodeId,
        owner: c.ref.owner,
        repo: c.ref.repo,
        number: c.ref.number,
      },
      worktree,
    );
    if (!started.ok) return started;
    // It runs on after this action returns (finding 9); the browser asks until `running` is false.
    registerRun(checkKey(c), { cancel: async () => undefined });
    void started.done
      .catch((error) => logSafe("a quick check failed inside the app", error))
      .finally(() => unregisterRun(checkKey(c)));
    const view = await quickCheckView(c.db, c.nodeId, true, null);
    return { ok: true, view: { ...view, running: true } };
  },
  async quickCheckView(c, configured) {
    const worktree = await open(c);
    const fingerprint = worktree
      ? (await combinedDiff(worktree, [])).fingerprint
      : null;
    const view = await quickCheckView(c.db, c.nodeId, configured, fingerprint);
    return { ...view, running: isLiveRun(checkKey(c)) };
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
    const folder = c.reposFolder;
    const made = await withWorktreeLock(
      worktreePathFor(folder, c.target),
      "refresh",
      () => ensureWorktree(folder, c.target),
    );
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
