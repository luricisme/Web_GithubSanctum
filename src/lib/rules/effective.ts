import { findConflicts, type Conflict } from "@/lib/rules/conflicts";
import type { RuleSetView, RuleView } from "@/lib/rules/schema";

// Exactly which rule sets and rules a run on a PR in one repository would use. One pure function:
// the preview of Setup and the run panel of features 007 and 008 both call it, so they cannot
// disagree (specs/006-setup-rules-models/research.md R3, contracts/run-panel-handoff.md).

export type LeftOutReason = "off" | "other_repositories";

export type EffectiveRules = {
  used: { set: { id: number; name: string }; rules: RuleView[] }[];
  leftOut: { set: { id: number; name: string }; reason: LeftOutReason }[];
  conflicts: Conflict[];
  moreConflicts: number;
};

/** `owner/name`, compared ignoring letter case. */
export function effectiveRules(
  sets: RuleSetView[],
  repo: string,
): EffectiveRules {
  const wanted = repo.toLowerCase();
  const used: EffectiveRules["used"] = [];
  const leftOut: EffectiveRules["leftOut"] = [];
  for (const set of sets) {
    const head = { id: set.id, name: set.name };
    if (!set.enabled) leftOut.push({ set: head, reason: "off" });
    else if (
      set.scope === "selected" &&
      !set.repos.some((entry) => entry.toLowerCase() === wanted)
    )
      leftOut.push({ set: head, reason: "other_repositories" });
    else used.push({ set: head, rules: set.rules });
  }
  const { conflicts, more } = findConflicts(
    used.flatMap(({ set, rules }) =>
      rules.map((rule) => ({
        ref: {
          setId: set.id,
          setName: set.name,
          ruleId: rule.id,
          title: rule.title,
          severity: rule.severity,
        },
        fileScope: rule.fileScope,
      })),
    ),
  );
  return { used, leftOut, conflicts, moreConflicts: more };
}
