import { findKeys } from "@/lib/issues/keys";
import type { LinkedIssuesLine } from "@/lib/issues/schema";
import { fetchPrFiles, type GithubClient } from "@/server/github";
import { linkedIssuesOn } from "@/server/settings/linked-issues";
import { jiraBaseUrl } from "@/server/issues/ready";

/** What `getRunPanel` knows about the PR for the preview. */
export type PanelTarget = { headRefName: string; title: string; body: string };

export type PanelLineDeps = {
  jiraBaseUrl: () => string | null;
  linkedIssuesOn: (owner: string, repo: string) => Promise<boolean>;
  files: (
    client: GithubClient,
    ref: { owner: string; repo: string; number: number },
  ) => Promise<{ files: { filename: string; patch?: string | null }[] }>;
};

const real: PanelLineDeps = {
  jiraBaseUrl,
  linkedIssuesOn,
  files: (client, ref) => fetchPrFiles(client, ref),
};

/**
 * Feature 011: the keys a run would load, as a preview made from what GitHub shows now (the run's own
 * search decides). Null when the feature is off or Jira is not set up; `keys: null` when the PR cannot be
 * read. No Jira request is made here.
 */
export async function linkedIssuesLine(
  client: GithubClient,
  ref: { owner: string; repo: string; number: number },
  target: PanelTarget,
  deps: PanelLineDeps = real,
): Promise<LinkedIssuesLine> {
  if (
    deps.jiraBaseUrl() === null ||
    !(await deps.linkedIssuesOn(ref.owner, ref.repo))
  )
    return null;
  try {
    const { files } = await deps.files(client, ref);
    const { keys, leftOut } = findKeys({
      files: files.map((f) => ({ path: f.filename, patch: f.patch ?? null })),
      branch: target.headRefName,
      title: target.title,
      body: target.body,
    });
    return { keys: keys.map((k) => k.key), leftOut };
  } catch {
    return { keys: null, leftOut: 0 };
  }
}
