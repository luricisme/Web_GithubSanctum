import type { RuleSetsPage } from "@/lib/rules/rows";
import { EffectivePreview } from "./EffectivePreview";
import { ImportForm } from "./ImportForm";
import { RuleSetList } from "./RuleSetList";
import { RuleStats } from "./RuleStats";
import { StarterPicker } from "./StarterPicker";

export function RuleSetsPanel({ page }: { page: RuleSetsPage }) {
  return (
    <section aria-labelledby="rule-sets-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="rule-sets-title" className="m-0 text-2xl font-bold">
          Rule sets
        </h1>
        <p className="m-0 text-sm text-ink-2">
          Your own review rules, kept on this machine. Nothing here is sent to
          GitHub.
        </p>
      </header>
      <RuleSetList sets={page.sets} />
      <StarterPicker />
      <ImportForm />
      {page.sets.length > 0 ? (
        <EffectivePreview repositories={page.repositories} />
      ) : null}
      {page.stats.length > 0 ? <RuleStats stats={page.stats} /> : null}
    </section>
  );
}
