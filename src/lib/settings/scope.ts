import type { RuleKind, ScopeMode } from "./schema";

// Which repositories the inbox shows (data-model.md "Visible rows"). Pure, so the server, the
// picker and the tests all use the same rules. Matching is case-insensitive; an empty rule name
// covers the whole owner.

export type ScopeSettings = { repoScope: ScopeMode; keepReviewed: boolean };
export type ScopeRule = { kind: RuleKind; owner: string; name: string };
export type ScopedRow = {
  owner: string;
  repo: string;
  list: "mine" | "review";
  reviewReason: "requested" | "reviewed_changed" | null;
};

function ruleMatches(
  rules: ScopeRule[],
  kind: RuleKind,
  owner: string,
  repo: string,
): boolean {
  const o = owner.toLowerCase();
  const r = repo.toLowerCase();
  return rules.some(
    (rule) =>
      rule.kind === kind &&
      rule.owner.toLowerCase() === o &&
      (rule.name === "" || rule.name.toLowerCase() === r),
  );
}

/** Whether one repository is shown under the scope: hidden rules apply in `all_except_hidden`, selected rules in `only_selected`. */
export function isShown(
  settings: Pick<ScopeSettings, "repoScope">,
  rules: ScopeRule[],
  owner: string,
  repo: string,
): boolean {
  return settings.repoScope === "only_selected"
    ? ruleMatches(rules, "selected", owner, repo)
    : !ruleMatches(rules, "hidden", owner, repo);
}

export function visibleRows<T extends ScopedRow>(
  rows: T[],
  settings: ScopeSettings,
  rules: ScopeRule[],
): T[] {
  return rows.filter((row) => {
    if (!isShown(settings, rules, row.owner, row.repo)) return false;
    if (!settings.keepReviewed && row.reviewReason === "reviewed_changed") {
      return false;
    }
    return true;
  });
}

/**
 * True when the scope leaves nothing to show: `only_selected` with no selection, or every known
 * repository hidden. Drives the `empty-hidden` state (contracts/inbox-data-and-states.md).
 */
export function scopeShowsNothing(
  known: { owner: string; name: string }[],
  settings: Pick<ScopeSettings, "repoScope">,
  rules: ScopeRule[],
): boolean {
  if (
    settings.repoScope === "only_selected" &&
    !rules.some((rule) => rule.kind === "selected")
  ) {
    return true;
  }
  return (
    known.length > 0 &&
    known.every((repo) => !isShown(settings, rules, repo.owner, repo.name))
  );
}
