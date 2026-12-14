// A finding names its rule by title; it counts as that rule only if the title is one of the rules the
// run applied (specs/007-ai-review-line-comments/contracts/review-run.md). Anything else is general
// practice, so a made-up rule name never reaches the draft. Pure.

export type AppliedRule = { title: string; setName: string };

const norm = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function mapRule(
  named: string | null,
  applied: readonly AppliedRule[],
): AppliedRule | null {
  if (named === null) return null;
  const wanted = norm(named);
  if (wanted === "") return null;
  return applied.find((rule) => norm(rule.title) === wanted) ?? null;
}
