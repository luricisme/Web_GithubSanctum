import type { RowText } from "@/lib/connections/github-status";
import { visibleEscapes } from "@/lib/pr/text";
import type { IssueFailureReason, IssueNotice } from "./schema";

// The sentences of the linked-issues feature (specs/011-linked-issues/contracts/setup-and-panel.md). Pure.
// Only variable NAMES and a display name appear here, never a value.

export type JiraStatusView =
  | { kind: "not_configured"; missing: string[] }
  | {
      kind: "connected";
      displayName: string;
      zephyr: "ready" | "not_configured";
    }
  | { kind: "rejected" }
  | { kind: "unreachable" };

export function jiraText(status: JiraStatusView): RowText {
  switch (status.kind) {
    case "connected": {
      const name = visibleEscapes(status.displayName);
      return {
        word: "Connected",
        tone: "ok",
        detail:
          status.zephyr === "ready"
            ? `Connected as ${name}. Zephyr test steps are included.`
            : `Connected as ${name}. Zephyr test steps are not included (no Zephyr values).`,
        fix: null,
      };
    }
    case "not_configured":
      return {
        word: "Not connected",
        tone: "attention",
        detail: `Missing in the .env file: ${status.missing.join(", ")}.`,
        fix: "Add them as shown below, restart the app, then check again.",
      };
    case "rejected":
      return {
        word: "Not accepted",
        tone: "error",
        detail: "Jira did not accept the account email and API token.",
        fix: "Check the values below, restart the app, then check again.",
      };
    case "unreachable":
      return {
        word: "Unreachable",
        tone: "error",
        detail: "Jira could not be reached.",
        fix: "Check your network and JIRA_BASE_URL, then check again.",
      };
  }
}

/** The line under a locked checkbox, or null when the box is not locked. */
export function repoLock(ready: boolean): string | null {
  return ready ? null : "Connect Jira in Setup → Connections first.";
}

const REASON: Record<IssueFailureReason, string> = {
  not_found: "not found",
  forbidden: "not permitted",
  unavailable: "Jira unavailable",
  timed_out: "timed out",
  unauthorized: "credentials not accepted",
};
export const issueReasonText = (reason: IssueFailureReason): string =>
  REASON[reason];

export function issueNoticeText(notice: IssueNotice): string {
  switch (notice) {
    case "unauthorized":
      return "Jira did not accept the credentials; no issues were loaded.";
    case "timed_out":
      return "Loading took longer than 60 seconds; the issues listed arrived in time.";
    case "zephyr_failed":
      return "Zephyr test steps could not be loaded for some issues.";
  }
}

export const leftOutKeysText = (n: number) => `${n} keys not used (limit 20)`;
export const leftOutLinkedText = (n: number) =>
  `${n} linked issues not used (limit 50)`;
