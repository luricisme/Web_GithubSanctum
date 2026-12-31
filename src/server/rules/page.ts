import { toRow, type RuleSetsPage } from "@/lib/rules/rows";
import type { RuleSetView } from "@/lib/rules/schema";
import { loadRuleStats } from "@/server/activity/read";
import { readKnownRepositories } from "@/server/db/inbox-store";
import { getRuleSet, listRuleSets } from "@/server/rules/store";

// What the Rule sets pages load (specs/006-setup-rules-models/contracts/setup-actions.md).

/** Every repository the app knows from the fetch, as `owner/name`, lower case, sorted. */
async function knownNames(): Promise<string[]> {
  const known = await readKnownRepositories();
  return known.map((repo) => `${repo.owner}/${repo.name}`.toLowerCase()).sort();
}

/** The sets and the repositories the preview chooser offers (known ones plus those a set names). */
export async function loadRuleSetsPage(): Promise<RuleSetsPage> {
  const [sets, known, stats] = await Promise.all([
    listRuleSets(),
    knownNames(),
    loadRuleStats(),
  ]);
  const repositories = [
    ...new Set([...known, ...sets.flatMap((s) => s.repos)]),
  ].sort();
  return { sets: sets.map(toRow), repositories, stats };
}

/** One set with its rules and the known repositories, or null when the set does not exist. */
export async function loadRuleSetEditor(
  id: number,
): Promise<{ set: RuleSetView; known: string[] } | null> {
  const [set, known] = await Promise.all([getRuleSet(id), knownNames()]);
  return set ? { set, known } : null;
}

/** All sets with their rules, for `effectiveRules` (the preview now, the run panel later). */
export const loadRuleSetViews = (): Promise<RuleSetView[]> => listRuleSets();
