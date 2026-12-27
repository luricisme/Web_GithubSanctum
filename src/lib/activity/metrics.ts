// The success metrics of docs/product.md section 8 (feature 012), from what is already stored. Pure.

export type Metric = {
  label: string;
  target: string;
  /** Null when there is nothing to measure yet. */
  value: string | null;
  basis: string;
};

export type MetricFinding = {
  commentId: number | null;
  id: number;
  outcome: string;
  edited: boolean;
  ruleTitle: string | null;
};

/** One PR with a sent reply: its first Resolve run and its last reply. */
export type Cleared = { startedAt: Date; repliedAt: Date };

const share = (part: number, whole: number) =>
  whole === 0 ? null : `${Math.round((part / whole) * 100)}%`;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** `outcomes` are of AI findings of reviews (not self-reviews), oldest first. */
export function successMetrics(
  outcomes: MetricFinding[],
  cleared: Cleared[],
): Metric[] {
  // one finding is one comment id; a posted one stays posted whatever was written later
  const findings = new Map<string, MetricFinding>();
  for (const row of outcomes) {
    const key = row.commentId === null ? `row:${row.id}` : `${row.commentId}`;
    if (findings.get(key)?.outcome !== "posted") findings.set(key, row);
  }
  const all = [...findings.values()];
  const posted = all.filter((f) => f.outcome === "posted");
  const minutes = cleared.map(
    (c) => (c.repliedAt.getTime() - c.startedAt.getTime()) / 60_000,
  );
  return [
    {
      label: "Time to clear a PR (median, first Resolve run to last reply)",
      target: "≤ 10 minutes",
      value: minutes.length ? `${Math.round(median(minutes))} minutes` : null,
      basis: `${minutes.length} PRs`,
    },
    {
      label: "AI findings that were posted",
      target: "≥ 50%",
      value: share(posted.length, all.length),
      basis: `${posted.length} of ${all.length} findings`,
    },
    {
      label: "Posted AI comments left unedited",
      target: "≥ 70%",
      value: share(posted.filter((f) => !f.edited).length, posted.length),
      basis: `${posted.length} posted`,
    },
    {
      label: "AI findings that name one of my rules",
      target: "≥ 70%",
      value: share(all.filter((f) => f.ruleTitle).length, all.length),
      basis: `${all.length} findings`,
    },
  ];
}
