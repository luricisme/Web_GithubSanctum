import {
  AI_FAILURE_REASONS,
  fail,
  type AiFailureReason,
} from "@/lib/ai/failures";
import {
  PROPOSAL_FAILURE_TEXT,
  type ProposalFailure,
} from "@/lib/resolve/edits";
import type { ResolveFailureView } from "@/lib/resolve/schema";
import { SKIP_TEXT, type SkipReason } from "@/lib/resolve/targets";

// The sentence and next step for each way a resolve run can end badly, and the text of a per-target failure
// (specs/009-resolve-comments-flow/contracts/actions-and-status.md). Nothing from the model, GitHub or the
// machine is put in these messages. Pure.

export type ResolveFailureReason =
  | AiFailureReason
  | "nothing_usable"
  | "interrupted"
  | "preflight"
  | "pr_ended"
  | "dirty_worktree"
  | "no_targets";

const OWN: Record<
  | "nothing_usable"
  | "interrupted"
  | "preflight"
  | "pr_ended"
  | "dirty_worktree"
  | "no_targets",
  { message: string; next: string }
> = {
  nothing_usable: {
    message:
      "Copilot answered, but none of its changes could be made on the files of this pull request.",
    next: "Nothing was changed. Run it again, or select fewer comments.",
  },
  interrupted: {
    message: "The app was restarted while the run was working.",
    next: "Whatever finished before that is kept. Run it again for the rest.",
  },
  preflight: {
    message: "The run could not start.",
    next: "See what is missing in the panel, fix it in Setup, then try again.",
  },
  pr_ended: {
    message: "This pull request was merged or closed.",
    next: "Nothing was sent.",
  },
  dirty_worktree: {
    message:
      "The worktree of this pull request has changes that are not pushed yet.",
    next: "Push or discard your own changes in the worktree first.",
  },
  no_targets: {
    message:
      "None of the selected comments can be handled: they are resolved, done or gone.",
    next: "Select other comments.",
  },
};

const NEXT: Partial<Record<AiFailureReason, string>> = {
  copilot_not_installed: "Check Copilot CLI in Setup, Connections.",
  copilot_not_signed_in: "Check Copilot CLI in Setup, Connections.",
  copilot_too_old:
    "Update Copilot CLI, then check again in Setup, Connections.",
  model_unavailable: "Choose a model in Setup, Models.",
  repos_folder_unset: "Set the repos folder in Setup, Repositories.",
  repos_folder_unusable: "Check the repos folder in Setup, Repositories.",
  timeout: "Run it again, or select fewer comments.",
  output_too_large: "Select fewer comments and run it again.",
  run_in_progress: "Wait for the running job to finish, or cancel it.",
  fork_unsupported: "Fixes cannot be pushed to a fork. Reply by hand instead.",
};

export function resolveFailureView(
  reason: string,
  aiMessage?: string,
): ResolveFailureView {
  if (reason in OWN) {
    const own = OWN[reason as keyof typeof OWN];
    return { reason, message: own.message, next: own.next };
  }
  const known = (AI_FAILURE_REASONS as readonly string[]).includes(reason);
  return {
    reason: known ? reason : "internal",
    message:
      aiMessage ??
      (known ? fail(reason as AiFailureReason).message : undefined) ??
      "The run did not finish. Nothing was changed.",
    next:
      NEXT[reason as AiFailureReason] ??
      "Try again; if it keeps happening, check Setup, Connections.",
  };
}

/** The sentence under a target that got no proposal. */
export function targetFailureText(reason: string): string {
  if (reason in PROPOSAL_FAILURE_TEXT)
    return PROPOSAL_FAILURE_TEXT[reason as ProposalFailure];
  if (reason in SKIP_TEXT) return SKIP_TEXT[reason as SkipReason];
  return "This comment could not be handled.";
}
