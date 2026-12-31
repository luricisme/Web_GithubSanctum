import { z } from "zod";

// The closed set of failure codes shared by the fetch run, the Connections cards and the inbox
// notices (research R14). Only the code and a retry time are ever stored or shown; nothing from
// the underlying error, URL or token reaches a person.

export const ERROR_CODES = [
  "not_connected",
  "token_rejected",
  "missing_scope",
  "fine_grained_token",
  "sso_required",
  "rate_limited",
  "network",
  "github_unavailable",
  "partial",
  "result_cap",
  "database_unavailable",
  "pr_not_found",
  // Feature 007: the failures of writing a review (a read never raises them).
  "review_rejected",
  "access_denied",
  "outcome_unknown",
  "unknown",
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

type Copy = { sentence: string; next: string };

const COPY: Record<ErrorCode, Copy> = {
  not_connected: {
    sentence: "GitHub is not connected yet.",
    next: "Open Setup, Connections, and add your token.",
  },
  token_rejected: {
    sentence: "GitHub did not accept your token.",
    next: "Create a new classic token and replace it in Setup, Connections.",
  },
  missing_scope: {
    sentence: "Your token is missing a permission the app needs.",
    next: "Create a classic token with the repo and read:org permissions.",
  },
  fine_grained_token: {
    sentence: "Fine-grained tokens are not supported.",
    next: "Create a classic token with the repo and read:org permissions.",
  },
  sso_required: {
    sentence: "An organisation needs you to authorise your token first.",
    next: "Authorise the token for that organisation on GitHub, then fetch again.",
  },
  rate_limited: {
    sentence: "GitHub's request limit is reached.",
    next: "Wait until the time shown, then fetch again.",
  },
  network: {
    sentence: "GitHub could not be reached.",
    next: "Check your internet connection, then try again.",
  },
  github_unavailable: {
    sentence: "GitHub is having a problem right now.",
    next: "Try again in a few minutes.",
  },
  partial: {
    sentence: "Some of your data could not be fetched.",
    next: "Open Setup, Connections, to see what is missing.",
  },
  result_cap: {
    sentence: "You have more pull requests than GitHub lets the app list.",
    next: "Close or hide some, then fetch again.",
  },
  database_unavailable: {
    sentence: "The local database is not running.",
    next: "Start it from Setup, Schedule, then reload this page.",
  },
  pr_not_found: {
    sentence:
      "This pull request cannot be found, or your token cannot read it.",
    next: "Check the address, or open the pull request on GitHub.",
  },
  review_rejected: {
    sentence: "GitHub refused the review, so nothing was posted.",
    next: "Your draft is unchanged. Reload the diff, fix the comments it names, and send again.",
  },
  access_denied: {
    sentence: "GitHub did not allow this with your account.",
    next: "Check that you can review this pull request, and that the token has the repo permission.",
  },
  outcome_unknown: {
    sentence:
      "The connection dropped, so it is not known whether GitHub took the review.",
    next: "Nothing is sent again until the app has checked GitHub for it.",
  },
  unknown: {
    sentence: "Something went wrong while fetching.",
    next: "Try again; if it keeps happening, check Setup, Connections.",
  },
};

export type MessageOptions = {
  /** A ready-made local time such as "14:30", for rate_limited. */
  retryAtLabel?: string;
};

export function sentenceFor(
  code: ErrorCode,
  options: MessageOptions = {},
): string {
  const base = COPY[code].sentence;
  if (code === "rate_limited" && options.retryAtLabel) {
    return `${base} You can fetch again after ${options.retryAtLabel}.`;
  }
  return base;
}

export function nextStepFor(code: ErrorCode): string {
  return COPY[code].next;
}

/** A merged or closed PR is not an error: the app simply no longer tracks it (spec FR-004). */
export function notTrackedCopy(): { sentence: string; next: string } {
  return {
    sentence:
      "This pull request is merged or closed, so the app no longer tracks it.",
    next: "Open it on GitHub, or go back to the inbox.",
  };
}

/** The notice above a stored copy shown because the live load failed (spec US5-2, US5-4). */
export function storedCopyNotice(
  code: ErrorCode,
  loadedLabel: string,
  retryAtLabel?: string,
): string {
  return `${sentenceFor(code, { retryAtLabel })} Showing what was loaded at ${loadedLabel}; it may be out of date.`;
}
