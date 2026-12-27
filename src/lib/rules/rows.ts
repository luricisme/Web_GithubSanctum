import type { RuleStat } from "@/lib/activity/view";
import type { RuleSetView } from "@/lib/rules/schema";

// The list rows of the Rule sets page, built from the stored sets (pure; no database).

export type RuleSetRow = {
  id: number;
  name: string;
  enabled: boolean;
  scope: "all" | "selected";
  repoCount: number;
  ruleCount: number;
  version: number;
};

export type RuleSetsPage = {
  sets: RuleSetRow[];
  /** Repositories the preview chooser offers, `owner/name`. */
  repositories: string[];
  stats: RuleStat[];
};

export const toRow = (set: RuleSetView): RuleSetRow => ({
  id: set.id,
  name: set.name,
  enabled: set.enabled,
  scope: set.scope,
  repoCount: set.repos.length,
  ruleCount: set.rules.length,
  version: set.version,
});

export const scopeSummary = (row: Pick<RuleSetRow, "scope" | "repoCount">) =>
  row.scope === "all"
    ? "All repositories"
    : `${row.repoCount} ${row.repoCount === 1 ? "repository" : "repositories"}`;
