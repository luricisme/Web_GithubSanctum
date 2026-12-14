import { overlaps } from "@/lib/rules/patterns";
import type { Severity } from "@/lib/rules/limits";

// Duplicates and severity conflicts between the rules a run would use (specs/006-setup-rules-models,
// research.md R4). Deterministic and free: the same title (ignoring letter case and extra spaces) and
// overlapping file scopes. Contradictions in meaning are not detected.
// shortcut: file scopes overlap only when one is empty or they share an identical pattern; upgrade
// if feature 007 adds a glob matcher.

export type RuleRef = {
  setId: number;
  setName: string;
  ruleId: number;
  title: string;
  severity: Severity;
};

export type Conflict = {
  kind: "duplicate" | "severity_conflict";
  a: RuleRef;
  b: RuleRef;
};

export type Candidate = { ref: RuleRef; fileScope: string[] };

export const MAX_SHOWN_CONFLICTS = 50;

export const normaliseTitle = (title: string) =>
  title.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** Pairs in the order the rules are given; at most 50 are returned, `more` counts the rest. */
export function findConflicts(candidates: Candidate[]): {
  conflicts: Conflict[];
  more: number;
} {
  const groups = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const key = normaliseTitle(candidate.ref.title);
    groups.set(key, [...(groups.get(key) ?? []), candidate]);
  }
  const conflicts: Conflict[] = [];
  let more = 0;
  for (const group of groups.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        if (!overlaps(group[i].fileScope, group[j].fileScope)) continue;
        if (conflicts.length >= MAX_SHOWN_CONFLICTS) {
          more += 1;
          continue;
        }
        conflicts.push({
          kind:
            group[i].ref.severity === group[j].ref.severity
              ? "duplicate"
              : "severity_conflict",
          a: group[i].ref,
          b: group[j].ref,
        });
      }
    }
  }
  return { conflicts, more };
}
