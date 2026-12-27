import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  PAGE_SIZE,
  TYPES,
  ruleStats,
  toRow,
  type Filters,
} from "@/lib/activity/view";
import { getDb } from "@/server/db/client";
import {
  activityEntries as entries,
  draftComments,
  findingOutcomes,
  ruleSets,
  rules,
} from "@/server/db/schema";

// Read only (specs/010-activity-log): the log and the rule stats never write.

/** One page of the log, newest first, and the repositories that have entries at all. */
export async function loadActivity({ repo, type, page }: Filters) {
  const db = getDb();
  const name = sql<string>`lower(${entries.owner} || '/' || ${entries.repo})`;
  const [found, repositories] = await Promise.all([
    db
      .select()
      .from(entries)
      .where(
        and(
          repo ? eq(name, repo) : undefined,
          type ? inArray(entries.kind, [...TYPES[type].kinds]) : undefined,
        ),
      )
      .orderBy(desc(entries.at), desc(entries.id))
      .limit(PAGE_SIZE + 1)
      .offset((page - 1) * PAGE_SIZE),
    db.selectDistinct({ name }).from(entries).orderBy(name),
  ]);
  return {
    rows: found.slice(0, PAGE_SIZE).map(toRow),
    older: found.length > PAGE_SIZE,
    repositories: repositories.map((r) => r.name),
  };
}

export async function loadRuleStats() {
  const db = getDb();
  const [current, outcomes, drafted] = await Promise.all([
    db
      .select({ set: ruleSets.name, title: rules.title })
      .from(rules)
      .innerJoin(ruleSets, eq(rules.ruleSetId, ruleSets.id)),
    db.select().from(findingOutcomes).orderBy(asc(findingOutcomes.id)),
    db
      .select({
        id: draftComments.id,
        ruleSetName: draftComments.ruleSetName,
        ruleTitle: draftComments.ruleTitle,
      })
      .from(draftComments)
      .where(eq(draftComments.source, "ai")),
  ]);
  return ruleStats(current, outcomes, drafted);
}
