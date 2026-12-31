import { redactText } from "@/lib/ai/redact";

// The closed set of failure reasons of the Copilot integration (specs/005-copilot-cli-spike/
// contracts/failure-taxonomy.md). 006 to 008 map a reason to their UI; none adds a reason without
// amending that file. Every failure says what to do next and whether anything was changed.

export const AI_FAILURE_REASONS = [
  "copilot_not_installed",
  "copilot_not_signed_in",
  "copilot_too_old",
  "model_unavailable",
  "repos_folder_unset",
  "repos_folder_unusable",
  "repo_ambiguous",
  "clone_failed",
  "fetch_failed",
  "git_credentials",
  "head_missing",
  "worktree_dirty",
  "worktree_not_managed",
  "worktree_locked",
  "run_in_progress",
  "timeout",
  "cancelled",
  "output_too_large",
  "no_usable_output",
  "invalid_output",
  "review_modified_files",
  "copilot_failed",
  "fork_unsupported",
  "push_refused",
  "push_branch_moved",
  "push_credentials",
  "push_rejected",
  "commit_failed",
  "patch_failed",
  "stale_head",
  "internal",
] as const;

export type AiFailureReason = (typeof AI_FAILURE_REASONS)[number];

/** nothing: no file, ref or remote was altered. worktree: only the PR's worktree differs.
 * left_behind: something partial remains and is named in `detail`. */
export type Changed = "nothing" | "worktree" | "left_behind";

export type AiFailure = {
  reason: AiFailureReason;
  message: string;
  changed: Changed;
  /** Redacted, bounded text for logs; never a token. */
  detail?: string;
};

const TABLE: Record<AiFailureReason, { message: string; changed: Changed }> = {
  copilot_not_installed: {
    message:
      "Copilot CLI is not installed (or only as a script wrapper the app cannot start; install the standalone copilot.exe). Install it, then check again in Setup, Connections.",
    changed: "nothing",
  },
  copilot_not_signed_in: {
    message:
      "Copilot CLI has no usable model: it is not signed in, your plan offers none, or a custom provider needs an explicit model. Run `copilot login`, or choose a model, then try again.",
    changed: "nothing",
  },
  copilot_too_old: {
    message:
      "This Copilot CLI version is older than the one this app was proven with. Run `copilot update`.",
    changed: "nothing",
  },
  model_unavailable: {
    message:
      "That model is not available to your Copilot plan. Pick another model.",
    changed: "nothing",
  },
  repos_folder_unset: {
    message: "Set the repos folder in Setup, Repositories.",
    changed: "nothing",
  },
  repos_folder_unusable: {
    message:
      "The repos folder cannot be used: it is missing, not a folder, or not writable.",
    changed: "nothing",
  },
  repo_ambiguous: {
    message:
      "More than one clone of this repository was found in the repos folder. Keep one and remove the others.",
    changed: "nothing",
  },
  clone_failed: {
    message: "Could not clone the repository into the repos folder.",
    changed: "nothing",
  },
  fetch_failed: {
    message: "Could not fetch the pull request from GitHub.",
    changed: "nothing",
  },
  git_credentials: {
    message:
      "Git has no saved sign-in for this repository. Run `gh auth login` or `git fetch` once in a terminal.",
    changed: "nothing",
  },
  head_missing: {
    message:
      "The pull request changed while it was being prepared. Refresh the pull request and try again.",
    changed: "nothing",
  },
  worktree_dirty: {
    message:
      "The worktree for this pull request has uncommitted changes, so it was left as it is. Discard it to continue.",
    changed: "nothing",
  },
  worktree_not_managed: {
    message: "Refused: that folder is not a worktree this app created.",
    changed: "nothing",
  },
  worktree_locked: {
    message:
      "The worktree could not be removed because a file is in use. Close programs using it and discard again.",
    changed: "left_behind",
  },
  run_in_progress: {
    message:
      "A run is already in progress for this pull request. Cancel it first.",
    changed: "nothing",
  },
  timeout: {
    message: "The run took longer than its time limit and was stopped.",
    changed: "nothing",
  },
  cancelled: { message: "The run was cancelled.", changed: "nothing" },
  output_too_large: {
    message: "The AI produced more output than allowed and was stopped.",
    changed: "nothing",
  },
  no_usable_output: {
    message: "The AI finished without an answer. Try again.",
    changed: "nothing",
  },
  invalid_output: {
    message: "The AI answer could not be used. Try again.",
    changed: "nothing",
  },
  review_modified_files: {
    message:
      "Files in the worktree changed during the run, so no results were kept. Nothing was undone: open the worktree and keep or discard the changes.",
    changed: "worktree",
  },
  copilot_failed: {
    message: "Copilot CLI stopped with an error.",
    changed: "nothing",
  },
  fork_unsupported: {
    message: "Fixes cannot be pushed to a fork (not supported in v1).",
    changed: "nothing",
  },
  push_refused: {
    message: "Refused before running git. Nothing was pushed.",
    changed: "nothing",
  },
  push_branch_moved: {
    message:
      "The pull request branch changed on GitHub since this worktree was made. Refresh and run again. The app never forces a push.",
    changed: "nothing",
  },
  push_credentials: {
    message:
      "Git is not allowed to push to this branch (no saved sign-in or no write access).",
    changed: "nothing",
  },
  push_rejected: { message: "GitHub rejected the push.", changed: "nothing" },
  commit_failed: {
    message:
      "The commit could not be made: set user.name and user.email for this clone, or read the git message shown. Nothing was pushed.",
    changed: "nothing",
  },
  patch_failed: {
    message:
      "A proposal's change does not apply to the current files. Edit or reject it, or regenerate.",
    changed: "worktree",
  },
  stale_head: {
    message:
      "The pull request changed on GitHub since this was prepared. Refresh the worktree and regenerate.",
    changed: "nothing",
  },
  internal: {
    message: "Something went wrong inside the app. Nothing was changed.",
    changed: "nothing",
  },
};

export function defaultChanged(reason: AiFailureReason): Changed {
  return TABLE[reason].changed;
}

const MAX_DETAIL = 500;

/** Build a failure. `detail` is cleaned of token-shaped text and cut. */
export function fail(
  reason: AiFailureReason,
  detail?: string,
  changed?: Changed,
): AiFailure {
  const failure: AiFailure = {
    reason,
    message: TABLE[reason].message,
    changed: changed ?? TABLE[reason].changed,
  };
  if (detail) failure.detail = redactText(detail, MAX_DETAIL);
  return failure;
}

export type Result<T, E = AiFailure> =
  { ok: true; value: T } | { ok: false; failure: E };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = (failure: AiFailure): Result<never> => ({
  ok: false,
  failure,
});
