import { isShown, type ScopeRule, type ScopeSettings } from "./scope";
import type { RuleKind } from "./schema";

// The data behind the repository picker (contracts/setup-page.md, Repositories): every known
// repository grouped by owner with its "Shown in inbox" state, and the rule changes one switch
// causes. Pure, so the picker, the server actions and the tests agree.

export type KnownRepo = {
  owner: string;
  name: string;
  isPrivate: boolean;
  isArchived: boolean;
};

export type PickerRepo = KnownRepo & { shown: boolean; openPrs: number };

export type PickerOwner = {
  owner: string;
  repos: PickerRepo[];
  /** Every repository of the owner is shown, some are, or none is. */
  state: "all" | "some" | "none";
  openPrs: number;
};

const key = (owner: string, name: string) =>
  `${owner.toLowerCase()}/${name.toLowerCase()}`;

/** Owners in alphabetical order, each with its repositories, their state and my open PR counts. */
export function groupByOwner(
  known: KnownRepo[],
  rules: ScopeRule[],
  settings: Pick<ScopeSettings, "repoScope">,
  openPrCounts: Map<string, number>,
): PickerOwner[] {
  const owners = new Map<string, PickerRepo[]>();
  for (const repo of known) {
    const list = owners.get(repo.owner) ?? [];
    list.push({
      ...repo,
      shown: isShown(settings, rules, repo.owner, repo.name),
      openPrs: openPrCounts.get(key(repo.owner, repo.name)) ?? 0,
    });
    owners.set(repo.owner, list);
  }
  return [...owners.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "en", { sensitivity: "base" }))
    .map(([owner, repos]) => {
      repos.sort((a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
      );
      const shownCount = repos.filter((repo) => repo.shown).length;
      return {
        owner,
        repos,
        state:
          shownCount === repos.length
            ? "all"
            : shownCount === 0
              ? "none"
              : "some",
        openPrs: repos.reduce((sum, repo) => sum + repo.openPrs, 0),
      };
    });
}

/** Counts of stored pull requests per repository (case-insensitive key). */
export function countOpenPrs(
  rows: { owner: string; repo: string }[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const k = key(row.owner, row.repo);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

export type RepositoriesPage = {
  settings: {
    repoScope: ScopeSettings["repoScope"];
    keepReviewed: boolean;
    reposFolder: string | null;
    /** Feature 009: pre-tick "also resolve thread" in the reply step. */
    alsoResolveDefault: boolean;
  };
  rules: ScopeRule[];
  groups: PickerOwner[];
  /** ISO time of the fetch that listed the repositories, or null before the first fetch. */
  listedAt: string | null;
  /** Feature 011: are the Jira values present, and which repositories (`owner/name`, lower case) are on. */
  linkedIssues: { ready: boolean; on: string[] };
  /** Feature 009: the quick check command per repository (`owner/name`, lower case, to its text). */
  quickChecks: Record<string, string>;
};

export type RuleChange = {
  add: { kind: RuleKind; owner: string; name: string }[];
  remove: { kind: RuleKind; owner: string; name: string }[];
};

const lower = (rule: ScopeRule) => ({
  ...rule,
  owner: rule.owner.toLowerCase(),
  name: rule.name.toLowerCase(),
});

/**
 * The rule changes for switching one repository. In `all_except_hidden` a repository is hidden by a
 * hidden rule; in `only_selected` it is shown by a selected rule. A repository covered by an owner
 * rule is split out of it: the owner rule is replaced by rules for the owner's other repositories.
 */
export function planRepoToggle(
  mode: ScopeSettings["repoScope"],
  rules: ScopeRule[],
  owner: string,
  name: string,
  shown: boolean,
  ownerRepoNames: string[],
): RuleChange {
  const o = owner.toLowerCase();
  const n = name.toLowerCase();
  const kind: RuleKind = mode === "only_selected" ? "selected" : "hidden";
  const mine = rules.map(lower).filter((r) => r.kind === kind && r.owner === o);
  const ownerRule = mine.find((r) => r.name === "");
  const repoRule = mine.find((r) => r.name === n);
  const change: RuleChange = { add: [], remove: [] };
  // "Active" means the rule makes the repository shown (selected) or hidden (hidden).
  const wantRule = mode === "only_selected" ? shown : !shown;

  if (wantRule) {
    if (!ownerRule && !repoRule) change.add.push({ kind, owner: o, name: n });
    return change;
  }
  if (repoRule) change.remove.push({ kind, owner: o, name: n });
  if (ownerRule) {
    change.remove.push({ kind, owner: o, name: "" });
    for (const other of ownerRepoNames.map((x) => x.toLowerCase())) {
      if (other !== n && !mine.some((r) => r.name === other)) {
        change.add.push({ kind, owner: o, name: other });
      }
    }
  }
  return change;
}

/**
 * The rule changes for switching a whole owner: one owner rule (so repositories added later follow
 * it) and no repository rules of the same kind for that owner.
 */
export function planOwnerToggle(
  mode: ScopeSettings["repoScope"],
  rules: ScopeRule[],
  owner: string,
  shown: boolean,
): RuleChange {
  const o = owner.toLowerCase();
  const kind: RuleKind = mode === "only_selected" ? "selected" : "hidden";
  const mine = rules.map(lower).filter((r) => r.kind === kind && r.owner === o);
  const wantOwnerRule = mode === "only_selected" ? shown : !shown;
  const change: RuleChange = { add: [], remove: [] };
  for (const rule of mine) {
    if (rule.name !== "" || !wantOwnerRule) change.remove.push(rule);
  }
  if (wantOwnerRule && !mine.some((r) => r.name === "")) {
    change.add.push({ kind, owner: o, name: "" });
  }
  return change;
}
