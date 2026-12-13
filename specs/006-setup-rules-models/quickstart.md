# Quickstart: Validating Setup: Rule Sets and Models

Part A needs no GitHub account and no Copilot (this is what CI runs). Part B uses the real Copilot CLI
to read the model list, which sends no prompt and uses no premium request. Assumes features 001 to 005
are merged, Node 22 (`.nvmrc`), Podman, and `npm ci` done. Contracts: [setup-actions](./contracts/setup-actions.md),
[rule-set-file](./contracts/rule-set-file.md), [run-panel-handoff](./contracts/run-panel-handoff.md).

## A. Offline

### A1. Static and unit checks

```text
npm run typecheck && npm run lint && npm run format:check
npm run check:tokens && npm run check:contrast && npm run check:hairline
npm run test:unit && npm run test:ai
```

Expect: all pass, including limits, pattern validation, conflicts, effective rules, the Markdown format
round trip, starter sets (valid under the same schema, no real names), model status and fallback, and the
model read against the fake ACP process (single-flight, timeout, malformed answer, scrubbed environment).

### A2. Database tests

```text
npm run db:up
npm run db:migrate
npm run test:integration
```

Expect: four new tables; a second migrate changes nothing; names unique ignoring case; cascade delete;
the 100-rule limit; a stale `version` is refused; import and starter add are all-or-nothing; the
`model_settings` check refuses a default outside the ticked list; a model read never changes ticks or
defaults.

### A3. The app on the fixture stack

```text
npm run build
npm run stack:fixture        # http://127.0.0.1:3000
npm run test:e2e
```

Walk it by hand once:

1. Setup shows **Rule sets** and **Models** in the navigation. Rule sets is empty with one figure.
2. Add the TypeScript starter, edit a rule, add it again: two independent copies.
3. New set with three rules (one per severity, one file scope); rename, duplicate, switch the copy off,
   delete the original (the confirmation names the set and its rule count); reload: only the copy remains.
4. Scope a set to two repositories; open Effective rules preview for one of them, for another, and for a
   typed unknown one; compare with the expected sets; plant a duplicate and a severity conflict and see both
   flagged; a same-title pair with different file scopes is not flagged.
5. Export a set, delete it, import the file: identical. Import a file with a bad severity: nothing created and
   the message names the line.
6. Models: the stored state appears at once, the canned list follows; tick two, set different defaults, reload.
   Remove a ticked model from the canned list (override file), reload: it is flagged.
7. Make `copilot-models` fail in the override file: the message and the link to Connections appear, the stored
   list and choices are untouched.

### A4. Gates per page (`/setup/rule-sets`, `/setup/rule-sets/[id]`, `/setup/models`)

```text
npm run sloplint
npm run perf
npm run test:visual
```

Expect: zero sloplint FAIL (every REFLEX fixed or waived with a reason), axe clean in both themes, no
horizontal scroll at 375 px, Lighthouse within budget, visual baselines at 375, 768 and 1280.

## B. Real Copilot CLI (optional, no repository data)

```text
npm run ai:proof models --live
npm run dev                  # open http://127.0.0.1:3000/setup/models
```

Expect: the same models as the proof lists (about 4.5 s), `auto` shown once and labelled, the cost class as
Copilot reports it, Connections showing the same Copilot path and version the proof's `doctor` prints.
Nothing is written to GitHub or git.

## Test map (Constitution VIII)

| Story | Unit / ai | Integration | e2e |
|-------|-----------|-------------|-----|
| US1 rule sets | limits, schema, patterns | rules-store, rules-migration | setup-rule-sets |
| US2 models | models-read, settings | models-store | setup-models |
| US3 scope + preview | effective, conflicts | rules-store (scope) | setup-rule-sets |
| US4 starters | starters | rules-store (add) | setup-rule-sets |
| US5 import/export | markdown | rules-store (import) | setup-rule-sets |
