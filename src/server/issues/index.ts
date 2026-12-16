import { getJiraCredentials, getZephyrCredentials } from "@/lib/env";
import { jiraGetJson, JiraError, type JiraDeps } from "./client";
import { myselfSchema } from "./schemas";

// The one Jira and Zephyr module (constitution XIV, 1.5.0). Server-only and read-only: every request is a
// GET. See specs/011-linked-issues/contracts/jira-module.md and ./README.md.

export type JiraStatus =
  | { kind: "not_configured"; missing: string[] }
  | {
      kind: "connected";
      displayName: string;
      zephyr: "ready" | "not_configured";
    }
  | { kind: "rejected" }
  | { kind: "unreachable" };

const CHECK_MS = 10_000;

/** The Setup row: one read-only `GET /rest/api/2/myself`. Makes no request when a value is missing. */
export async function checkJira(deps?: JiraDeps): Promise<JiraStatus> {
  if (!deps?.credentials) {
    const found = getJiraCredentials();
    if ("missing" in found)
      return { kind: "not_configured", missing: found.missing };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timed_out"), CHECK_MS);
  try {
    const me = await jiraGetJson("/rest/api/2/myself", myselfSchema, {
      signal: controller.signal,
      deps,
    });
    return {
      kind: "connected",
      displayName: me.displayName,
      zephyr: getZephyrCredentials() ? "ready" : "not_configured",
    };
  } catch (error) {
    if (
      error instanceof JiraError &&
      (error.code === "unauthorized" || error.code === "forbidden")
    )
      return { kind: "rejected" };
    return { kind: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

export { fetchLinkedIssues } from "./load";
export type { FetchLinkedIssuesInput, LoadResult } from "./load";
