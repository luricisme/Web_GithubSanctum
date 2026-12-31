import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDesktop } from "@/lib/desktop/bridge";
import { getRuntimeConfig, savedKeys } from "@/lib/env";
import { issueToMarkdown } from "@/lib/issues/markdown";
import type { LoadedIssue } from "@/lib/issues/schema";
import type { JiraStatus } from "./index";
import type { FetchLinkedIssuesInput, LoadResult } from "./load";

// The Jira answers of the FIXTURE STACK (end-to-end tests, Lighthouse, the Hallmark gate): no network.
// Honoured only while SANCTUM_FIXTURE_TOOLS is set, which a real install never sets. The mode is
// "connected" (default), "not_configured" (no Jira values) or "unauthorized" (Jira rejects the login). A test
// sets it with tests/support/fixture-jira.override.json (tests/e2e/helpers/stack.ts); SANCTUM_FIXTURE_JIRA
// does the same for a stack started by hand.

export type CannedJiraMode = "connected" | "not_configured" | "unauthorized";

const OVERRIDE = resolve("tests/support/fixture-jira.override.json");

export function cannedJiraMode(): CannedJiraMode {
  let mode: unknown = process.env.SANCTUM_FIXTURE_JIRA;
  if (existsSync(OVERRIDE)) {
    try {
      mode = (JSON.parse(readFileSync(OVERRIDE, "utf8")) as { mode?: unknown })
        .mode;
    } catch {
      // an unreadable override leaves the default
    }
  }
  return mode === "not_configured" || mode === "unauthorized"
    ? mode
    : "connected";
}

// In the simulated desktop app Jira is there once its keys were entered.
const off = () =>
  cannedJiraMode() === "not_configured" || (isDesktop() && !savedKeys().jira);

export const fixtureJiraOn = () => Boolean(getRuntimeConfig().fixtureToolsPath);

/** `candidate`: values about to be saved are checked, so none has to be saved yet. */
export function cannedJiraStatus(candidate = false): JiraStatus {
  const mode = cannedJiraMode();
  if (!candidate && off())
    return {
      kind: "not_configured",
      missing: ["JIRA_BASE_URL", "JIRA_EMAIL", "JIRA_API_TOKEN"],
    };
  if (mode === "unauthorized") return { kind: "rejected" };
  return {
    kind: "connected",
    displayName: "Test Reviewer",
    zephyr: isDesktop() && !savedKeys().zephyr ? "not_configured" : "ready",
  };
}

/** The fixture stack's stand-in for "the Jira values are present". */
export const cannedJiraReady = (): boolean => !off();

const STEP_MS = Number(process.env.SANCTUM_FIXTURE_REVIEW_MS ?? 700);

const make = (
  over: Partial<LoadedIssue> & Pick<LoadedIssue, "key">,
): LoadedIssue => {
  const issue: LoadedIssue = {
    origin: "found",
    linkedFrom: null,
    type: "Task",
    status: "Open",
    resolution: null,
    summary: `Fixture issue ${over.key}`,
    labels: [],
    description: "A made-up issue for the fixture stack.",
    comments: [],
    links: [],
    steps: null,
    sourceFiles: [],
    openDefect: false,
    markdown: "",
    ...over,
  };
  issue.markdown = issueToMarkdown(issue);
  return issue;
};

/**
 * The fixture stack's issues stage: ABC-7 (a Test with an open bug and a resolved story linked), GHO-1
 * (unknown to Jira: silent), FOR-2 (not permitted: shown); every other key is not found. The mode
 * "unauthorized" rejects the login. It waits one fixture step so the stage is visible to a test.
 */
export async function cannedFetchIssues(
  input: Pick<FetchLinkedIssuesInput, "found"> & { signal?: AbortSignal },
): Promise<LoadResult> {
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, STEP_MS * 3); // long enough for the panel's poll to see the stage
    input.signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve(undefined);
    });
  });
  const issues: LoadedIssue[] = [];
  const failures: LoadResult["failures"] = [];
  if (cannedJiraMode() === "unauthorized")
    return {
      issues,
      failures: input.found.map((f) => ({
        key: f.key,
        reason: "unauthorized" as const,
        origin: "found" as const,
        silent: false,
      })),
      notices: ["unauthorized"],
      leftOutLinked: 0,
    };
  for (const found of input.found) {
    if (found.key === "ABC-7") {
      issues.push(
        make({
          key: "ABC-7",
          type: "Test",
          status: "In Progress",
          links: [
            { key: "AUTO-9", relation: "is blocked by" },
            { key: "DEF-12", relation: "relates to" },
          ],
        }),
        make({
          key: "AUTO-9",
          origin: "linked",
          linkedFrom: { key: "ABC-7", relation: "is blocked by" },
          type: "Bug",
          openDefect: true,
        }),
        make({
          key: "DEF-12",
          origin: "linked",
          linkedFrom: { key: "ABC-7", relation: "relates to" },
          type: "Story",
          status: "Done",
          resolution: "Done",
        }),
      );
    } else if (found.key === "FOR-2")
      failures.push({
        key: "FOR-2",
        reason: "forbidden",
        origin: "found",
        silent: false,
      });
    else
      failures.push({
        key: found.key,
        reason: "not_found",
        origin: "found",
        silent: true,
      });
  }
  return { issues, failures, notices: [], leftOutLinked: 0 };
}
