// A new finding is not added when the draft already holds one at the same place for the same rule,
// including one the user deleted (specs/007-ai-review-line-comments/research.md R19). Pure.

export type Placed = {
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  /** The rule's title; null means general practice. */
  ruleTitle: string | null;
};

const norm = (title: string | null) =>
  title === null ? null : title.trim().replace(/\s+/g, " ").toLowerCase();

export function isDuplicateFinding(
  candidate: Placed,
  existing: readonly Placed[],
): boolean {
  return existing.some(
    (other) =>
      other.path === candidate.path &&
      other.side === candidate.side &&
      other.line === candidate.line &&
      norm(other.ruleTitle) === norm(candidate.ruleTitle),
  );
}
