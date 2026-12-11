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
    next: "Create a new classic token and put it in the .env file.",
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
