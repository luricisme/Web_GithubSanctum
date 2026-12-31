import { max } from "drizzle-orm";
import {
  countOpenPrs,
  groupByOwner,
  type RepositoriesPage,
} from "@/lib/settings/repositories";
import { getDb } from "@/server/db/client";
import { knownRepositories } from "@/server/db/schema";
import { readKnownRepositories, readRows } from "@/server/db/inbox-store";
import { jiraBaseUrl } from "@/server/issues/ready";
import { readLinkedIssueRepos } from "./linked-issues";
import { readQuickChecks } from "./quick-check";
import { getSettings, listRules } from "./store";

export type { RepositoriesPage };

/** Everything the Repositories section shows (contracts/setup-page.md). */
export async function loadRepositoriesPage(): Promise<RepositoriesPage> {
  const [{ settings }, rules, known, rows, listed, linkedOn, quickChecks] =
    await Promise.all([
      getSettings(),
      listRules(),
      readKnownRepositories(),
      readRows(),
      getDb()
        .select({ at: max(knownRepositories.lastSeenAt) })
        .from(knownRepositories),
      readLinkedIssueRepos(),
      readQuickChecks(),
    ]);
  return {
    settings: {
      repoScope: settings.repoScope,
      keepReviewed: settings.keepReviewed,
      reposFolder: settings.reposFolder,
      alsoResolveDefault: settings.alsoResolveDefault,
    },
    rules,
    groups: groupByOwner(
      known.map((repo) => ({
        owner: repo.owner,
        name: repo.name,
        isPrivate: repo.isPrivate,
        isArchived: repo.isArchived,
      })),
      rules,
      settings,
      countOpenPrs(rows),
    ),
    listedAt: listed[0]?.at?.toISOString() ?? null,
    linkedIssues: {
      // Values present, not "accepted by Jira": the Connections page shows that (spec FR-003).
      ready: jiraBaseUrl() !== null,
      on: linkedOn,
    },
    quickChecks,
  };
}
