import { describe, expect, it } from "vitest";
import {
  issueNoticeText,
  issueReasonText,
  jiraText,
  repoLock,
} from "@/lib/issues/status";

describe("jiraText", () => {
  it("says connected with and without Zephyr", () => {
    expect(
      jiraText({
        kind: "connected",
        displayName: "Test Reviewer",
        zephyr: "ready",
      }),
    ).toEqual({
      word: "Connected",
      tone: "ok",
      detail: "Connected as Test Reviewer. Zephyr test steps are included.",
      fix: null,
    });
    expect(
      jiraText({
        kind: "connected",
        displayName: "Test Reviewer",
        zephyr: "not_configured",
      }).detail,
    ).toContain("Zephyr test steps are not included");
  });
  it("names the missing variables and nothing else", () => {
    const row = jiraText({
      kind: "not_configured",
      missing: ["JIRA_EMAIL", "JIRA_API_TOKEN"],
    });
    expect(row.detail).toBe(
      "Missing in the .env file: JIRA_EMAIL, JIRA_API_TOKEN.",
    );
    expect(row.tone).toBe("attention");
  });
  it("says rejected and unreachable in plain words", () => {
    expect(jiraText({ kind: "rejected" }).detail).toMatch(/did not accept/);
    expect(jiraText({ kind: "unreachable" }).detail).toMatch(
      /could not be reached/,
    );
  });
  it("makes invisible characters of a display name visible", () => {
    expect(
      jiraText({ kind: "connected", displayName: "A\u202EB", zephyr: "ready" })
        .detail,
    ).toContain("\\u{202E}");
  });
});

it("repoLock gives a sentence only when Jira is not ready", () => {
  expect(repoLock(true)).toBeNull();
  expect(repoLock(false)).toMatch(/Connect Jira/);
});

it("has a sentence for every reason and notice", () => {
  for (const reason of [
    "not_found",
    "forbidden",
    "unavailable",
    "timed_out",
    "unauthorized",
  ] as const)
    expect(issueReasonText(reason)).not.toBe("");
  for (const notice of ["unauthorized", "timed_out", "zephyr_failed"] as const)
    expect(issueNoticeText(notice)).toMatch(/\.$/);
});
