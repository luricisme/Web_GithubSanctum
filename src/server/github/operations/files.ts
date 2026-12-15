import type { PrRef } from "@/lib/pr/address";
import { now } from "@/server/clock";
import type { GithubClient } from "../client";
import { GithubError, toGithubError } from "../errors";
import { restFilesPageSchema, type RestFileItem } from "../schemas";

// The changed files of a pull request, with each file's patch: the only source of both (feature 004).
// Shared by the PR detail and by the review flow (feature 007), which validates comment positions
// against exactly what GitHub shows. Read-only: `GET` only. GitHub's own cap is 3,000 files.

const MAX_FILE_PAGES = 30;
const FILES_PER_PAGE = 100;

export async function fetchPrFiles(
  client: GithubClient,
  ref: PrRef,
): Promise<{ files: RestFileItem[]; truncated: boolean }> {
  const files: RestFileItem[] = [];
  for (let page = 1; page <= MAX_FILE_PAGES; page += 1) {
    let data: unknown;
    try {
      ({ data } = await client.request(
        "GET /repos/{owner}/{repo}/pulls/{pull_number}/files",
        {
          owner: ref.owner,
          repo: ref.repo,
          pull_number: ref.number,
          per_page: FILES_PER_PAGE,
          page,
        },
      ));
    } catch (error) {
      throw toGithubError(error, now());
    }
    const parsed = restFilesPageSchema.safeParse(data);
    if (!parsed.success) throw new GithubError("unknown");
    files.push(...parsed.data);
    if (parsed.data.length < FILES_PER_PAGE) return { files, truncated: false };
  }
  // 30 full pages: GitHub stops listing here, so the list may be partial.
  return { files, truncated: true };
}
