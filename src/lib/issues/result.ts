import type { IssueSnapshot, IssuesResult } from "./schema";

// What the run panel may show of a run's issues (specs/011-linked-issues/contracts/setup-and-panel.md,
// "Payload safety"): keys, types, statuses, reasons and counts, never a description, comment, step or summary.

/** `https://site/browse/KEY` from a plain https origin, else "" (no link rather than a doubtful one). */
function browseUrl(base: string, key: string): string {
  try {
    const url = new URL(base);
    if (
      url.protocol !== "https:" ||
      url.pathname !== "/" ||
      url.username ||
      url.password
    )
      return "";
    return `${url.origin}/browse/${key}`;
  } catch {
    return "";
  }
}

export function issuesResultOf(snapshot: IssueSnapshot): IssuesResult {
  return {
    loaded: snapshot.issues.map((issue) => ({
      key: issue.key,
      type: issue.type,
      status: issue.status,
      url: browseUrl(snapshot.jiraBaseUrl, issue.key),
      openDefect: issue.openDefect,
      linkedFrom: issue.linkedFrom?.key ?? null,
    })),
    // a found key that Jira did not know was most likely caught by mistake: not shown (spec FR-009)
    failed: snapshot.failures
      .filter((f) => !f.silent)
      .map((f) => ({ key: f.key, reason: f.reason })),
    notices: snapshot.notices,
    leftOutKeys: snapshot.leftOutKeys,
    leftOutLinked: snapshot.leftOutLinked,
  };
}
