import { AI_FAILURE_REASONS, type AiFailureReason } from "@/lib/ai/failures";
import type { RunStatusView } from "./schema";

// The sentence and the next step for each way a review run can end badly (specs/007-ai-review-line-
// comments/contracts/review-run.md, "Status payload"). 005's closed reasons carry their own sentence
// (`AiFailure.message`); this adds the three reasons that belong to the review flow. Nothing from the
// model, GitHub or the machine is ever put in the payload. Pure.

export type ReviewFailureReason =
  AiFailureReason | "nothing_usable" | "interrupted" | "preflight" | "pr_ended";

const OWN: Record<
  "nothing_usable" | "interrupted" | "preflight" | "pr_ended" | "since_missing",
  { message: string; next: string }
> = {
  nothing_usable: {
    message:
      "Copilot answered, but none of its findings could be placed on the lines this pull request changed.",
    next: "Nothing was added to your draft. Run the review again, or limit it to fewer files.",
  },
  interrupted: {
    message: "The app was restarted while the review was running.",
    next: "Whatever finished before that is in your draft. Run the review again for the rest.",
  },
  preflight: {
    message: "The review could not start.",
    next: "See what is missing in the panel, fix it in Setup, then try again.",
  },
  since_missing: {
    message:
      "The commit of your last review is no longer in the pull request, so only what changed since then cannot be found.",
    next: "Run the review on the whole pull request instead.",
  },
  pr_ended: {
    message: "This pull request was merged or closed.",
    next: "Nothing was sent. Unsent comments are kept read-only in Drafts of closed PRs.",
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
  timeout: "Run it again, or limit the review to fewer files.",
  output_too_large: "Limit the review to fewer files and run it again.",
  run_in_progress: "Wait for the running review to finish, or cancel it.",
};

export function failureView(
  reason: string,
  aiMessage?: string,
): NonNullable<RunStatusView["failure"]> {
  if (reason in OWN) {
    const own = OWN[reason as keyof typeof OWN];
    return { reason, message: own.message, next: own.next };
  }
  const known = (AI_FAILURE_REASONS as readonly string[]).includes(reason);
  return {
    reason: known ? reason : "internal",
    message:
      aiMessage ??
      "The review did not finish. Nothing was added to your draft.",
    next:
      NEXT[reason as AiFailureReason] ??
      "Try again; if it keeps happening, check Setup, Connections.",
  };
}
