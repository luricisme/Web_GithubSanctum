import type { ProposalView, ResolveRunStatus } from "@/lib/resolve/schema";
import type { WorktreeState } from "@/lib/resolve/state";

// The results and the data the resolve server actions return (specs/009-resolve-comments-flow/contracts/
// actions-and-status.md). They live here, not in src/app/pr/resolve-actions.ts, because a "use server" file
// may export async functions only. Pure.

export type ResolveActionCode =
  | "invalid_input"
  | "unavailable"
  | "not_found"
  | "pr_ended"
  | "not_mine"
  | "fork_unsupported"
  | "run_in_progress"
  | "too_many_runs"
  | "preview_changed"
  | "preflight"
  | "worktree_changed"
  | "no_worktree"
  | "stale_head"
  | "illegal_state"
  | "nothing_to_apply"
  | "nothing_to_commit"
  | "commit_failed"
  | "push_failed"
  | "diff_rejected"
  | "applied"
  | "not_ready"
  | "token_rejected"
  | "rate_limited"
  | "sso_required"
  | "access_denied"
  | "review_rejected"
  | "outcome_unknown"
  | "pr_not_found"
  | "github_unavailable"
  | "network"
  | "editor_unavailable"
  | "has_changes"
  | "unknown";

export type ResolveActionResult<T = Record<never, never>> =
  | ({ ok: true } & T)
  | {
      ok: false;
      code: ResolveActionCode;
      message: string;
      retryAt?: string | null;
    };

// Plain words for the person; nothing from the database, from GitHub or from Copilot.
const MESSAGES: Record<ResolveActionCode, string> = {
  invalid_input: "That was not understood, so nothing was changed.",
  unavailable:
    "That could not be done. Check that the local database is running, then try again.",
  not_found: "That no longer exists, so nothing was changed.",
  pr_ended: "This pull request was merged or closed, so nothing can be sent.",
  not_mine: "Resolve with AI is only for pull requests you wrote.",
  fork_unsupported:
    "This pull request comes from a fork, so a fix cannot be pushed to it (not supported yet). You can still reply by hand.",
  too_many_runs:
    "Three runs are already working. Wait for one to finish, or cancel it.",
  run_in_progress: "A run is already working on this pull request.",
  preview_changed:
    "The worktree changed after the preview. Check the new diff, then confirm again.",
  preflight: "The run cannot start yet. See what is missing in the panel.",
  worktree_changed:
    "The worktree of this pull request has changes that are not pushed. Push or discard them first.",
  no_worktree: "There is no worktree for this pull request yet.",
  stale_head:
    "The pull request changed on GitHub since this was prepared. Refresh the worktree and regenerate.",
  illegal_state: "That cannot be done to this proposal now.",
  nothing_to_apply: "No approved proposal has a change to apply.",
  nothing_to_commit: "There is nothing to commit.",
  commit_failed:
    "The commit could not be made. Nothing was pushed and your changes are still in the worktree.",
  push_failed:
    "The push did not go through. The commit stays in the worktree and nothing was forced.",
  diff_rejected: "That diff does not apply to the files, so it was not saved.",
  applied: "Use Back to proposals before editing a diff.",
  not_ready: "That is not ready yet.",
  token_rejected:
    "GitHub did not accept the token. Check it in Setup, Connections.",
  rate_limited: "GitHub is limiting requests right now. Try again later.",
  sso_required:
    "This organisation needs the token authorised for single sign-on. See Setup, Connections.",
  access_denied:
    "GitHub refused this because your account is not allowed to do it here.",
  review_rejected: "GitHub refused it, so nothing was posted.",
  outcome_unknown:
    "The connection dropped, so it is not known whether GitHub took it. It is checked before anything is sent again.",
  pr_not_found: "GitHub could not find this pull request or thread.",
  github_unavailable: "GitHub is not answering right now. Nothing was sent.",
  network: "GitHub could not be reached. Nothing was sent.",
  editor_unavailable:
    "VS Code could not be started. Open the folder shown yourself.",
  has_changes:
    "The worktree holds changes that are not pushed. Confirm to discard them.",
  unknown: "Something went wrong, and nothing was changed.",
};

export function failure(
  code: ResolveActionCode,
  extra: Partial<Extract<ResolveActionResult, { ok: false }>> = {},
): Extract<ResolveActionResult, { ok: false }> {
  return { ok: false, code, message: MESSAGES[code], ...extra };
}

export const messageFor = (code: ResolveActionCode) => MESSAGES[code];

export type CombinedFileView = {
  path: string;
  source: "ai" | "hand";
  diff: string;
  added: number;
  removed: number;
};

export type CommitPreviewView = {
  message: string;
  branch: string;
  repo: string;
  files: CombinedFileView[];
  unpushedCommit: boolean;
  fingerprint: string;
};

export type PushView = {
  id: number;
  commitOid: string;
  commitUrl: string;
  branch: string;
  at: string;
  /** The clone has this branch checked out: pull before going on (FR-017). */
  pullReminder: boolean;
};

export type ReplyView = {
  id: number;
  targetKind: "thread" | "general";
  targetId: string;
  proposalId: number | null;
  path: string | null;
  line: number | null;
  noChange: boolean;
  body: string;
  alsoResolve: boolean;
  state: "draft" | "sending" | "sent" | "failed" | "skipped";
  resolveState: "none" | "pending" | "done" | "failed" | "skipped";
  error: string | null;
  pushId: number | null;
};

export type QuickCheckView = {
  configured: boolean;
  status: "passed" | "failed" | "timed_out" | null;
  outputTail: string;
  durationMs: number;
  ranAt: string | null;
  /** The worktree changed since the check ran. */
  outOfDate: boolean;
  /** A check is running now; the fields above are the last finished one. */
  running: boolean;
};

/** The part of the panel that changes while I work (contracts/actions-and-status.md, `getResolveState`). */
export type ResolvePanelState = {
  headOid: string;
  worktree: WorktreeState;
  runningRunId: number | null;
  lastRun: ResolveRunStatus | null;
  proposals: ProposalView[];
  push: PushView | null;
  replies: ReplyView[];
  quickCheck: QuickCheckView;
  /** Proposals were made against an older head than the PR has now. */
  stale: boolean;
};

/** What the resolve part of the PR page needs (contracts/actions-and-status.md, `getResolvePanel`). */
export type ResolvePanelData = ResolvePanelState & {
  nodeId: string;
  mine: boolean;
  fork: boolean;
  preflight:
    | { ok: true }
    | {
        ok: false;
        missing: "copilot" | "reposFolder" | "model";
        message: string;
        link: string;
      };
  models: { id: string; name: string; usage: string | null }[];
  defaultModel: string | null;
  ruleSets: { id: number; name: string; ticked: boolean }[];
  noRules: boolean;
  alsoResolveDefault: boolean;
};
