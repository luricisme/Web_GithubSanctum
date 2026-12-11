import type { ErrorCode } from "./messages";
import { sentenceFor } from "./messages";
import { formatExactDate } from "./format";
import type { InboxView } from "./schema";
import type { InboxState } from "./state";

// Pure decisions for the home page (contracts/inbox-data-and-states.md): which state to show, and
// which notice to put above the rows. No database and no clock, so they are tested directly.

export type RunInfo = {
  status: "running" | "success" | "partial" | "failed";
  errorCode: ErrorCode | null;
  retryAt: Date | null;
  finishedAt: Date | null;
  /** Organisations GitHub left out. */
  ssoCount: number;
  /** Their names, when known; the notice names them. */
  ssoOrganizations?: string[];
};

export type DeriveInput = {
  /** A valid `?state=` value, or undefined. */
  forced: InboxState | undefined;
  hasToken: boolean;
  /** Any pull request is stored (before the scope is applied). */
  hasStoredRows: boolean;
  visibleCount: number;
  /** The scope leaves nothing to show (everything hidden, or Only selected with no selection). */
  scopeEmpty: boolean;
  /** The newest run, running or finished. */
  latest: RunInfo | undefined;
  /** A run has ever stored data. */
  hasGoodRun: boolean;
};

const CONNECTION_FAILURES: ErrorCode[] = [
  "token_rejected",
  "missing_scope",
  "fine_grained_token",
  "not_connected",
];

/** The first match wins (contracts/inbox-data-and-states.md, "State derivation"). */
export function deriveState(input: DeriveInput): InboxState {
  if (input.forced) return input.forced;
  const nothingStored = !input.hasGoodRun && !input.hasStoredRows;
  if (!input.hasToken && nothingStored) return "empty-unconnected";
  if (
    nothingStored &&
    input.latest?.status === "failed" &&
    input.latest.errorCode &&
    CONNECTION_FAILURES.includes(input.latest.errorCode)
  ) {
    return "empty-unconnected";
  }
  if (nothingStored && input.latest?.status === "running") return "loading";
  if (nothingStored && input.latest?.status === "failed") return "failed";
  if (input.scopeEmpty) return "empty-hidden";
  if (input.visibleCount === 0) return "empty-none";
  return "ready";
}

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
});

/** "14:30" in the server's local time, for "you can fetch again after …". */
export function timeLabel(date: Date): string {
  return clock.format(date);
}

type Notice = NonNullable<InboxView["notice"]>;

/**
 * The notice above the rows. Only a finished run that failed or was partial produces one, and
 * only when there is data to keep showing (the rows stay; the notice says how fresh they are).
 */
export function buildNotice(input: {
  latestFinished: RunInfo | undefined;
  lastGoodAt: Date | null;
  hasStoredRows: boolean;
  now: Date;
}): Notice | null {
  const run = input.latestFinished;
  if (!run || !input.hasStoredRows) return null;
  const since = input.lastGoodAt
    ? `Showing the fetch from ${formatExactDate(input.lastGoodAt)}. `
    : "";

  if (run.status === "failed" && run.errorCode) {
    if (
      run.errorCode === "rate_limited" &&
      run.retryAt &&
      run.retryAt.getTime() > input.now.getTime()
    ) {
      return {
        kind: "rate_limited",
        code: "rate_limited",
        text: `${since}${sentenceFor("rate_limited", { retryAtLabel: timeLabel(run.retryAt) })}`,
        retryAt: run.retryAt.toISOString(),
        retryInMs: run.retryAt.getTime() - input.now.getTime(),
      };
    }
    return {
      kind: "out_of_date",
      code: run.errorCode,
      text: `${since}The latest fetch failed. ${sentenceFor(run.errorCode)}`,
      retryAt: null,
      retryInMs: null,
    };
  }

  if (run.status === "partial") {
    const names = run.ssoOrganizations ?? [];
    let text: string;
    if (names.length > 0) {
      text = `Some organisations could not be fetched: ${names.join(", ")}. Authorise your token for them on GitHub.`;
    } else if (run.ssoCount > 0) {
      text = `${run.ssoCount} ${run.ssoCount === 1 ? "organisation needs" : "organisations need"} you to authorise your token on GitHub.`;
    } else {
      text = sentenceFor(run.errorCode ?? "partial");
    }
    return {
      kind: "partial",
      code: run.errorCode ?? "partial",
      text,
      retryAt: null,
      retryInMs: null,
    };
  }
  return null;
}
