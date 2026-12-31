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

/** `desktop`: the keys are entered under the row instead of in the .env file (feature 014). */
export function jiraText(status: JiraStatusView, desktop = false): RowText {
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
        detail: desktop
          ? "No Jira key is saved, so AI reviews run without Jira issues."
          : `Missing in the .env file: ${status.missing.join(", ")}.`,
        fix: desktop
          ? null
          : "Add them as shown below, restart the app, then check again.",
      };
    case "rejected":
      return {
        word: "Not accepted",
        tone: "error",
        detail: "Jira did not accept the account email and API token.",
        fix: desktop
          ? "Replace the saved values below."
          : "Check the values below, restart the app, then check again.",
      };
    case "unreachable":
      return {
        word: "Unreachable",
        tone: "error",
        detail: "Jira could not be reached.",
        fix: desktop
          ? "Check your network and the Jira address, then check again."
          : "Check your network and JIRA_BASE_URL, then check again.",
      };
  }
}

/** The Zephyr row, which only the desktop app has. Zephyr itself is never asked (FR-016). */
export function zephyrText(saved: { jira: boolean; zephyr: boolean }): RowText {
  if (saved.jira && saved.zephyr)
    return {
      word: "Saved",
      tone: "ok",
      detail: "Zephyr test steps are added to Jira issues in AI reviews.",
      fix: null,
    };
  return {
    word: saved.zephyr ? "Not in use" : "Not connected",
    tone: "attention",
    detail: "Zephyr adds test steps to Jira issues.",
    fix: saved.jira ? null : "Save Jira first.",
  };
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
