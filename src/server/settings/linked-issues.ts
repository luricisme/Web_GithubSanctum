import { and, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { linkedIssueRepos } from "@/server/db/schema";

// The "Fetch linked Jira issues" setting per repository (feature 011, specs/011-linked-issues/data-model.md).
// A row means on; the owner and name compare case-insensitively like the unique index.

const same = (owner: string, name: string) =>
  and(
    sql`lower(${linkedIssueRepos.owner}) = ${owner.toLowerCase()}`,
    sql`lower(${linkedIssueRepos.name}) = ${name.toLowerCase()}`,
  );

/** `owner/name` in lower case, one per repository that is on. */
export async function readLinkedIssueRepos(): Promise<string[]> {
  const rows = await getDb().select().from(linkedIssueRepos);
  return rows.map((r) => `${r.owner}/${r.name}`.toLowerCase());
}

export async function setLinkedIssueRepo(
  owner: string,
  name: string,
  on: boolean,
): Promise<void> {
  const db = getDb();
  if (on)
    await db
      .insert(linkedIssueRepos)
      .values({ owner, name })
      .onConflictDoNothing();
  else await db.delete(linkedIssueRepos).where(same(owner, name));
}

export async function linkedIssuesOn(
  owner: string,
  name: string,
): Promise<boolean> {
  const rows = await getDb()
    .select({ owner: linkedIssueRepos.owner })
    .from(linkedIssueRepos)
    .where(same(owner, name))
    .limit(1);
  return rows.length > 0;
}
