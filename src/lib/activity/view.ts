// The activity log and the rule stats (specs/010-activity-log): filter parsing, what a row shows of a
// stored entry, and how findings are counted per rule. Pure; the queries are in server/activity.

export const PAGE_SIZE = 50;

export const TYPES = {
  commits: { label: "Commits and pushes", kinds: ["commit_pushed"] },
  reviews: {
    label: "Reviews",
    kinds: ["review_submitted", "pending_review_deleted"],
  },
  replies: { label: "Replies", kinds: ["thread_reply", "pr_comment"] },
  resolved: { label: "Resolved threads", kinds: ["thread_resolved"] },
  local: {
    label: "On this machine",
    kinds: ["clone", "worktree_prepared", "quick_check"],
  },
} as const;

export type TypeKey = keyof typeof TYPES;
export type Filters = {
  repo: string | null;
  type: TypeKey | null;
  page: number;
};

/** Anything unknown in the address counts as not set. */
export function parseFilters(
  params: Record<string, string | string[] | undefined>,
): Filters {
  const one = (name: string) =>
    typeof params[name] === "string" ? (params[name] as string) : "";
  const repo = one("repo");
  const type = one("type");
  const page = Number(one("page"));
  return {
    repo: /^[\w.-]+\/[\w.-]+$/.test(repo) ? repo.toLowerCase() : null,
    type: Object.hasOwn(TYPES, type) ? (type as TypeKey) : null,
    page: Number.isSafeInteger(page) && page > 1 && page < 1e6 ? page : 1,
  };
}

export function activityHref({ repo, type, page }: Filters): string {
  const query = new URLSearchParams();
  if (repo) query.set("repo", repo);
  if (type) query.set("type", type);
  if (page > 1) query.set("page", String(page));
  return query.size ? `/activity?${query}` : "/activity";
}

export type StoredEntry = {
  id: number;
  at: Date;
  kind: string;
  owner: string;
  repo: string;
  number: number | null;
  what: string;
  whereText: string;
  source: string;
  detail: Record<string, unknown>;
  result: string;
};

/** What the page shows. The stored `detail` holds local paths, so only two values are taken from it. */
export function toRow(entry: StoredEntry) {
  const { owner, repo, number, detail } = entry;
  const type = Object.values(TYPES).find((t) =>
    (t.kinds as readonly string[]).includes(entry.kind),
  );
  const failed = entry.result !== "ok";
  const why = detail.reason ?? detail.status;
  const oid = detail.commitOid;
  const base = `https://github.com/${owner}/${repo}`;
  const github = entry.whereText.startsWith("https://github.com/")
    ? entry.whereText
    : !failed && typeof oid === "string" && /^[0-9a-f]{40}$/.test(oid)
      ? `${base}/commit/${oid}`
      : number
        ? `${base}/pull/${number}`
        : null;
  return {
    id: entry.id,
    at: entry.at,
    type: type?.label ?? entry.kind,
    what: entry.what,
    repo: `${owner}/${repo}`,
    number,
    href: number ? `/pr/${owner}/${repo}/${number}` : null,
    github,
    source: entry.source === "user" ? "By hand" : entry.source,
    failed,
    reason: failed && typeof why === "string" ? why.replaceAll("_", " ") : null,
  };
}

export type ActivityRow = ReturnType<typeof toRow>;

export const DELETE_REASONS = {
  wrong: "wrong",
  not_relevant: "not relevant",
  duplicate: "duplicate",
  too_minor: "too minor",
  none: "no reason",
} as const;

type RuleRef = { ruleSetName: string | null; ruleTitle: string | null };
export type OutcomeRow = RuleRef & {
  id: number;
  commentId: number | null;
  outcome: string;
  reason: string | null;
};

export type RuleStat = {
  set: string;
  title: string;
  /** False when no current rule has this set and title. */
  current: boolean;
  produced: number;
  posted: number;
  fixed: number;
  deleted: number;
  reasons: Partial<Record<keyof typeof DELETE_REASONS, number>>;
  notSent: number;
};

// A posted or fixed finding stays so even when discarding its draft later wrote another row.
const rank = (outcome: string) =>
  outcome === "posted" ? 2 : outcome === "fixed" ? 1 : 0;

/**
 * One finding is one comment id, counted once. `outcomes` come oldest first; `drafted` are the AI
 * comments still stored, which count as not sent when they have no outcome.
 */
export function ruleStats(
  rules: { set: string; title: string }[],
  outcomes: OutcomeRow[],
  drafted: (RuleRef & { id: number })[],
): RuleStat[] {
  const findings = new Map<number | string, OutcomeRow | RuleRef>();
  for (const d of drafted) findings.set(d.id, d);
  for (const row of outcomes) {
    const key = row.commentId ?? `row:${row.id}`;
    const seen = findings.get(key);
    if (
      !seen ||
      !("outcome" in seen) ||
      rank(row.outcome) >= rank(seen.outcome)
    )
      findings.set(key, row);
  }

  const stats = new Map<string, RuleStat>();
  const stat = (set: string, title: string, current: boolean) => {
    const key = JSON.stringify([set, title]);
    let found = stats.get(key);
    if (!found) {
      found = {
        set,
        title,
        current,
        produced: 0,
        posted: 0,
        fixed: 0,
        deleted: 0,
        reasons: {},
        notSent: 0,
      };
      stats.set(key, found);
    }
    return found;
  };
  for (const rule of rules) stat(rule.set, rule.title, true);
  for (const finding of findings.values()) {
    if (!finding.ruleTitle) continue;
    const s = stat(finding.ruleSetName ?? "", finding.ruleTitle, false);
    s.produced += 1;
    const outcome = "outcome" in finding ? finding.outcome : null;
    if (outcome === "posted") s.posted += 1;
    else if (outcome === "fixed") s.fixed += 1;
    else if (outcome === "deleted" && "reason" in finding) {
      s.deleted += 1;
      const reason = (finding.reason ?? "none") as keyof typeof DELETE_REASONS;
      s.reasons[reason] = (s.reasons[reason] ?? 0) + 1;
    } else s.notSent += 1;
  }
  return [...stats.values()].sort(
    (a, b) =>
      b.produced - a.produced ||
      a.set.localeCompare(b.set) ||
      a.title.localeCompare(b.title),
  );
}
