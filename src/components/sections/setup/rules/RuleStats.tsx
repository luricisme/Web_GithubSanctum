import { DELETE_REASONS, type RuleStat } from "@/lib/activity/view";

// How each rule has done, so a noisy one can be fixed or dropped (specs/010-activity-log, US3).

function counts(s: RuleStat): string {
  if (s.produced === 0) return "No findings yet";
  const reasons = Object.entries(DELETE_REASONS)
    .map(([key, label]) => {
      const n = s.reasons[key as keyof typeof DELETE_REASONS];
      return n ? `${n} ${label}` : null;
    })
    .filter(Boolean)
    .join(", ");
  return [
    `${s.produced} ${s.produced === 1 ? "finding" : "findings"}`,
    `${s.posted} posted`,
    `${s.fixed} fixed`,
    `${s.deleted} deleted${reasons ? ` (${reasons})` : ""}`,
    `${s.notSent} not sent`,
  ].join(" · ");
}

export function RuleStats({ stats }: { stats: RuleStat[] }) {
  return (
    <section aria-labelledby="rule-stats-title" className="flex flex-col gap-2">
      <h2 id="rule-stats-title" className="m-0 text-lg">
        Rule stats
      </h2>
      <ul className="m-0 list-none bw-t-hair border-rule p-0">
        {stats.map((s) => (
          <li
            key={JSON.stringify([s.set, s.title])}
            data-rule-stat={s.title}
            className="flex flex-col gap-1 bw-b-hair py-3 wrap-anywhere"
          >
            <p className="m-0 text-sm font-medium">{s.title}</p>
            <p className="m-0 text-sm text-ink-2">
              {s.set}
              {s.current ? "" : " · no longer in your rule sets"}
            </p>
            <p className="tabular m-0 text-sm text-ink-2">{counts(s)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
