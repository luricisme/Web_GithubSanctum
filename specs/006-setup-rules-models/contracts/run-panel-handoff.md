# Contract: what features 007 and 008 read from this feature

All pure, importable from the client and the server, no database. The server side gives them the
inputs through the loaders named below.

## Rule sets

```ts
// src/lib/rules/effective.ts
type RuleSetView = { id: number; name: string; enabled: boolean; scope: "all" | "selected";
  repos: string[]; rules: RuleView[] };            // repos as "owner/name"
type RuleView = { id: number; title: string; severity: "blocker" | "major" | "minor" | "nit";
  rationale: string; fileScope: string[]; goodExample: string | null; badExample: string | null };
effectiveRules(sets: RuleSetView[], repo: string): EffectiveRules;   // data-model.md
// src/server/rules/page.ts
loadRuleSetViews(): Promise<RuleSetView[]>;          // all sets, rules in id order
```

- The run panel **pre-ticks** `effectiveRules(...).used[].set.id`, and lets the user untick or tick
  any enabled set for one run. A run uses the rules of the ticked sets. When none is ticked the run
  says "no rules applied" and falls back to general good practice (product 6.3).
- A rule's `fileScope` is a list of safe patterns with an empty list meaning all files; **matching
  to changed files is 007's job** (this feature does not ship a matcher).
- **Rule text is untrusted input.** 007 must put it into a prompt file as data, with the same
  prompt-injection handling as PR text (decision record, finding 9: prompts travel in a file), and
  must budget its size (up to about 6 KB per rule, 100 rules per set).

## Models

```ts
// src/lib/models/settings.ts
type ModelSettingsView = { ticked: string[]; reviewDefault: string | null;
  resolveDefault: string | null; list: ModelInfo[] | null; listedAt: string | null };
selectableModels(view): ModelInfo[];                         // ticked, enabled, still offered
modelFor(flow: "review" | "resolve", view, chosen?: string | null):
  { model: string } | { model: null; reason: "no_default" | "default_not_offered" | "not_chosen" };
// src/server/models/store.ts
loadModelSettings(): Promise<ModelSettingsView>;
```

- `modelFor` returns the user's per-run choice when it is selectable, else the flow's default when it
  is selectable, else `null` with the reason, so the panel asks the user to choose or points to
  Setup, Models. It never returns a "CLI default": a run always names a model (decision record,
  finding 8), and `startRun` already refuses a blank one.
- The stored list is the last good read, so the run panel never starts Copilot to list models.
- A model id from storage is re-validated by `MODEL_NAME` before it reaches `startRun`.
