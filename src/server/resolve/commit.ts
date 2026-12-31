import { fail, type AiFailure } from "@/lib/ai/failures";
import { checkPushTarget } from "@/lib/ai/push-guard";
import type { PrTarget, PushAttempt, Worktree } from "@/lib/ai/types";
import type { PrRef } from "@/lib/pr/address";
import { draftCommitMessage, type HandledItem } from "@/lib/resolve/draft-text";
import type { TargetKind } from "@/lib/resolve/schema";
import { git } from "@/server/ai/git";
import { pushHead } from "@/server/ai/push";
import { acquireRunLock } from "@/server/ai/run-lock";
import { now as clockNow } from "@/server/clock";
import { recordActivity } from "@/server/activity/record";
import { registerRun, unregisterRun } from "@/server/runs/active-runs";
import {
  asState,
  insertPush,
  liveProposals,
  transition,
  type Db,
  type ProposalRow,
  type PushRow,
} from "./store";
import {
  combinedDiff,
  diffText,
  fingerprintOf,
  resetIndex,
  type Combined,
} from "./apply";
import { markFindingsFixed } from "./findings";

// The one commit and the one push of the flow (specs/009-resolve-comments-flow/research.md R5 and R6). Both
// happen only after the confirm that showed the message, the branch and the files. The commit is made with the
// git identity of the clone, with `--no-verify` (a repository hook is a project command: it never starts by
// itself), and the push is the existing `pushHead`: a normal push of HEAD to the PR's head branch, never forced.

const GIT_MS = 120_000;

export type CommitFailure =
  | {
      code:
        "stale_head" | "nothing_to_commit" | "not_ready" | "preview_changed";
      message: string;
    }
  | { code: "ai"; failure: AiFailure };

export type CommitPreview = {
  message: string;
  subject: string;
  branch: string;
  repo: string;
  combined: Combined;
  /** What the confirm sends back: the diff's hash, or the id of the commit that waits to be pushed. */
  fingerprint: string;
  /** A commit from an earlier attempt waits to be pushed (the push failed after the commit). */
  unpushedCommit: boolean;
};

const itemOf = (row: ProposalRow): HandledItem => ({
  targetKind: row.targetKind as TargetKind,
  path: row.targetPath,
  line: row.targetLine,
  explanation: row.explanation,
  noChange: row.noChange,
});

/** True when HEAD is a commit on top of the PR's head: an earlier commit that was never pushed. */
export async function hasUnpushedCommit(
  worktree: Pick<Worktree, "path" | "headOid">,
  prHeadOid: string,
): Promise<boolean> {
  if (worktree.headOid === prHeadOid) return false;
  const ancestor = await git(
    ["merge-base", "--is-ancestor", prHeadOid, "HEAD"],
    {
      cwd: worktree.path,
      timeoutMs: GIT_MS,
    },
  );
  return ancestor.ok;
}

/** What the confirm shows. Reads only; nothing is staged, committed or pushed. */
export async function prepareCommit(
  db: Db,
  nodeId: string,
  worktree: Worktree,
  target: PrTarget,
): Promise<
  { ok: true; preview: CommitPreview } | { ok: false; failure: CommitFailure }
> {
  const proposals = await liveProposals(db, nodeId);
  const applied = proposals.filter(
    (p) => asState(p) === "applied" && !p.noChange,
  );
  const unpushed = await hasUnpushedCommit(worktree, target.headOid);
  if (!unpushed && applied.some((p) => p.headOid !== target.headOid))
    return {
      ok: false,
      failure: { code: "stale_head", message: fail("stale_head").message },
    };
  const branch = checkPushTarget(target);
  if (!branch.ok)
    return { ok: false, failure: { code: "ai", failure: branch.failure } };
  const combined = await combinedDiff(
    worktree,
    applied.map((p) => p.diff),
    unpushed ? [target.headOid, "HEAD"] : undefined,
  );
  if (combined.files.length === 0 && !unpushed)
    return {
      ok: false,
      failure: {
        code: "nothing_to_commit",
        message: "There is nothing to commit.",
      },
    };
  const draft = draftCommitMessage(applied.map(itemOf));
  return {
    ok: true,
    preview: {
      message: draft.text,
      subject: draft.subject,
      branch: branch.value.branch,
      repo: target.headRepo,
      combined,
      fingerprint: unpushed ? worktree.headOid : combined.fingerprint,
      unpushedCommit: unpushed,
    },
  };
}

export type CommitDeps = {
  now: () => Date;
  push: (input: {
    worktree: Worktree;
    target: PrTarget;
  }) => Promise<PushAttempt>;
};
export const realCommitDeps = (): CommitDeps => ({
  now: clockNow,
  push: pushHead,
});

export type CommitOutcome =
  | {
      ok: true;
      push: PushRow;
      commitOid: string;
      commitUrl: string;
      branch: string;
      pullReminder: boolean;
      proposalIds: number[];
    }
  | { ok: false; failure: CommitFailure; push?: PushRow };

const cleanMessage = (text: string) => text.replace(/\0/g, "").trim();

async function identityOf(worktree: Pick<Worktree, "path">): Promise<boolean> {
  for (const key of ["user.name", "user.email"]) {
    const value = await git(["config", "--get", key], {
      cwd: worktree.path,
      timeoutMs: GIT_MS,
    });
    if (!value.ok || value.stdout.trim() === "") return false;
  }
  return true;
}

/** Is the PR's head branch checked out in the clone the worktree belongs to (the user's own checkout)? */
async function branchCheckedOutInClone(
  worktree: Pick<Worktree, "clonePath">,
  branch: string,
): Promise<boolean> {
  const current = await git(["branch", "--show-current"], {
    cwd: worktree.clonePath,
    timeoutMs: GIT_MS,
  });
  return current.ok && current.stdout.trim() === branch;
}

/**
 * Commits what is in the worktree (the applied proposals and my own changes) as one commit and pushes it.
 * The run lock is held across both, so no Copilot run can start in between.
 */
export async function commitAndPush(
  db: Db,
  input: {
    nodeId: string;
    ref: PrRef;
    message: string;
    fingerprint: string;
  },
  worktree: Worktree,
  target: PrTarget,
  deps: CommitDeps = realCommitDeps(),
): Promise<CommitOutcome> {
  const message = cleanMessage(input.message);
  if (message === "")
    return {
      ok: false,
      failure: { code: "not_ready", message: "The commit message is empty." },
    };
  const branch = checkPushTarget(target);
  if (!branch.ok)
    return { ok: false, failure: { code: "ai", failure: branch.failure } };

  const proposals = await liveProposals(db, input.nodeId);
  const applied = proposals.filter(
    (p) => asState(p) === "applied" && !p.noChange,
  );
  const unpushed = await hasUnpushedCommit(worktree, target.headOid);
  if (!unpushed && applied.some((p) => p.headOid !== target.headOid))
    return {
      ok: false,
      failure: { code: "stale_head", message: fail("stale_head").message },
    };

  const lock = await acquireRunLock(worktree.path, "fix");
  if (!lock.ok)
    return { ok: false, failure: { code: "ai", failure: lock.failure } };
  const at = deps.now();
  const audit = {
    owner: input.ref.owner,
    repo: input.ref.repo,
    number: input.ref.number,
    where: `${input.ref.owner}/${input.ref.repo}#${input.ref.number}`,
  };
  const changed = {
    ok: false,
    failure: {
      code: "preview_changed",
      message: "The worktree changed after the preview.",
    },
  } as const;
  const running = `push:${input.nodeId}`;
  registerRun(running, {
    what: `Commit and push to ${audit.where}`,
    cancel: async () => undefined,
  });
  try {
    let commitOid: string;
    if (unpushed) {
      if (input.fingerprint !== worktree.headOid) return changed;
      // The commit of an earlier attempt: push it as it is, never make a second one.
      commitOid = worktree.headOid;
    } else {
      if (!(await identityOf(worktree)))
        return {
          ok: false,
          failure: {
            code: "ai",
            failure: fail(
              "commit_failed",
              "no git identity (user.name, user.email)",
            ),
          },
        };
      await git(["reset", "-q"], { cwd: worktree.path, timeoutMs: GIT_MS });
      const staged = await git(["add", "-A"], {
        cwd: worktree.path,
        timeoutMs: GIT_MS,
      });
      if (!staged.ok)
        return {
          ok: false,
          failure: {
            code: "ai",
            failure: fail("commit_failed", staged.stderr),
          },
        };
      const changes = await git(["diff", "--cached", "--quiet"], {
        cwd: worktree.path,
        timeoutMs: GIT_MS,
      });
      if (changes.ok)
        return {
          ok: false,
          failure: {
            code: "nothing_to_commit",
            message: "There is nothing to commit.",
          },
        };
      // What is staged is what was shown, or nothing is committed (constitution XI).
      const shown = await diffText(worktree, ["--cached", "HEAD"]);
      if (fingerprintOf(shown) !== input.fingerprint) {
        await resetIndex(worktree);
        return changed;
      }
      const made = await git(["commit", "--no-verify", "-q", "-m", message], {
        cwd: worktree.path,
        timeoutMs: GIT_MS,
      });
      if (!made.ok) {
        await git(["reset", "-q"], { cwd: worktree.path, timeoutMs: GIT_MS });
        return {
          ok: false,
          failure: {
            code: "ai",
            failure: fail("commit_failed", made.stderr || made.stdout),
          },
        };
      }
      const head = await git(["rev-parse", "HEAD"], {
        cwd: worktree.path,
        timeoutMs: GIT_MS,
      });
      commitOid = head.stdout.trim();
    }

    const files = (await changedFilesOf(worktree, commitOid)).map((path) => ({
      path,
      source: aiPaths(applied).has(path) ? ("ai" as const) : ("hand" as const),
    }));
    const attempt = await deps.push({
      worktree: { ...worktree, headOid: commitOid },
      target,
    });
    const base = {
      nodeId: input.nodeId,
      owner: input.ref.owner,
      repo: input.ref.repo,
      number: input.ref.number,
      commitOid,
      branch: branch.value.branch,
      message,
      files,
      proposalIds: applied.map((p) => p.id),
    };
    if (attempt.outcome === "failed") {
      const row = await insertPush(
        db,
        { ...base, outcome: "failed", failureReason: attempt.failure.reason },
        at,
      );
      await recordActivity(db, {
        kind: "commit_pushed",
        owner: audit.owner,
        repo: audit.repo,
        number: audit.number,
        what: "Commit made but not pushed",
        where: audit.where,
        source: `proposals ${base.proposalIds.join(", ")}`,
        detail: {
          commitOid,
          branch: base.branch,
          reason: attempt.failure.reason,
        },
        result: "failed",
        at,
      });
      return {
        ok: false,
        failure: { code: "ai", failure: attempt.failure },
        push: row,
      };
    }
    const row = await insertPush(
      db,
      { ...base, pushedOid: attempt.pushedOid, outcome: "pushed" },
      at,
    );
    for (const proposal of applied)
      await transition(db, proposal.id, "pushed", { pushId: row.id }, at);
    await recordActivity(db, {
      kind: "commit_pushed",
      owner: audit.owner,
      repo: audit.repo,
      number: audit.number,
      what: `Pushed one commit to ${base.branch}`,
      where: audit.where,
      source: `proposals ${base.proposalIds.join(", ")}`,
      detail: {
        commitOid,
        branch: base.branch,
        files: files.map((f) => f.path),
      },
      at,
    });
    await markFindingsFixed(db, applied, input.ref, commitOid);
    return {
      ok: true,
      push: row,
      commitOid,
      commitUrl: `https://github.com/${input.ref.owner}/${input.ref.repo}/commit/${commitOid}`,
      branch: base.branch,
      pullReminder: await branchCheckedOutInClone(worktree, base.branch),
      proposalIds: base.proposalIds,
    };
  } finally {
    unregisterRun(running);
    await lock.value();
  }
}

const aiPaths = (applied: ProposalRow[]) =>
  new Set(applied.flatMap((p) => diffPaths(p.diff)));

function diffPaths(diff: string): string[] {
  return [...diff.matchAll(/^\+\+\+ b\/(.+)$/gm)].map((m) => m[1]);
}

async function changedFilesOf(
  worktree: Pick<Worktree, "path">,
  commitOid: string,
): Promise<string[]> {
  const result = await git(
    [
      "-c",
      "core.quotepath=false",
      "diff-tree",
      "--no-commit-id",
      "--name-only",
      "-r",
      "--root",
      commitOid,
    ],
    { cwd: worktree.path, timeoutMs: GIT_MS },
  );
  return result.ok ? result.stdout.split(/\r?\n/).filter(Boolean) : [];
}
