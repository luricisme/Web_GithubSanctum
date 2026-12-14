---

description: "Task list for Feature 006: Setup: Rule Sets and Models"
---

# Tasks: Setup: Rule Sets and Models

**Input**: Design documents from `/specs/006-setup-rules-models/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (setup-actions,
rule-set-file, run-panel-handoff), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and every page ends with
the Hallmark sloplint, accessibility and visual-regression tasks. Within a story, write the tests
first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1 and US2 (P1), US3 and US4 (P2), US5 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US5)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)
- Constitution rules that apply to every task: no token, secret or real GitHub data in the
  repository; no hardcoded color, font, size or spacing (tokens only; no token or `design.md`
  change); no GitHub or git access of any kind; the only Copilot call is the existing
  `listModels()`; text typed by the user, imported from a file or reported by Copilot is rendered as
  React text, never as HTML or Markdown; `src/components/**` and `"use client"` files never import
  `@/server/*`; no new runtime dependency

## Shape of the work

Phase 2 builds the shared base once: the schema and migration, and the pure limits, Zod schemas and
pattern rules. **US1 (rule sets) and US2 (models) are each an MVP and independent of each other**
(different tables, routes and components; both append one entry to `SETUP_SECTIONS`, so do the two
entries one after the other). US3 (scope and preview) and US4 (starters) extend the rule-set pages
and depend on US1. US5 (Markdown import and export) depends on US1. Pure logic with no database or
UI (limits, patterns, conflicts, effective rules, Markdown, starters, model status) can be written
in parallel from the start.

## Phase 1: Setup

- [X] T001 (the shadcn CLI could not be reached, so textarea.tsx was written by hand on the tokens of input.tsx) Add the shadcn `textarea` component with `npx shadcn@latest add textarea` (components.json already set), read the generated src/components/ui/textarea.tsx, and replace any literal color, size or font with the project tokens used by src/components/ui/input.tsx

---

## Phase 2: Foundational (blocks all stories)

- [X] T002 Add the four tables to src/server/db/schema.ts exactly as in data-model.md: `ruleSets` (unique index on `lower(name)`, scope check, version), `ruleSetRepos` (FK cascade, unique on `rule_set_id, lower(owner), lower(name)`), `rules` (FK cascade, index `rule_set_id, id`, severity check, `file_scope` jsonb default `[]`), `modelSettings` (singleton `id = 1`, `ticked` jsonb default `[]`, `review_default`, `resolve_default`, `last_list` jsonb, `listed_at`); update the schema file's header comment to list specs/006-setup-rules-models/data-model.md
- [X] T003 Run `npx drizzle-kit generate --name rules_models` to create drizzle/0003_rules_models.sql and its meta files; open the SQL and write the two defaults `CHECK` constraints as `review_default is null or jsonb_exists(ticked, review_default)` (and the same for `resolve_default`) because drizzle cannot express them; run `npm run db:migrate` twice against the local database to prove it is repeatable
- [X] T004 [P] Create src/lib/rules/limits.ts exporting the constants of research.md R9 (`MAX_RULE_SETS` 50, `MAX_RULES_PER_SET` 100, `MAX_NAME` 80, `MAX_TITLE` 120, `MAX_TEXT` 2000, `MAX_PATTERNS` 20, `MAX_PATTERN` 200, `MAX_REPOS` 200, `MAX_FILE_BYTES` 256 * 1024) and the severity list `SEVERITIES = ["blocker","major","minor","nit"]`
- [X] T005 [P] Create src/lib/rules/patterns.ts exporting `normalisePattern(input): { ok: true; pattern } | { ok: false; message }` implementing the syntax rule at the end of research.md R9 (trim, `\` to `/`, no empty, no leading `/` or drive letter, no `..` segment, no control characters, none of `, \` { } [ ] ! "`, length limit) and `overlaps(a: string[], b: string[]): boolean` (true when either list is empty or they share an identical pattern)
- [X] T006 [P] Create src/lib/rules/schema.ts with Zod schemas: `ruleSetNameSchema` (trim, 1 to 80), `ruleInputSchema` (title 1 to 120, one line, must not start with `#` after trim; severity enum; rationale and both examples at most 2000 characters, CRLF to LF, trailing whitespace of the whole value trimmed, an empty example becomes `null`; `fileScope` array of at most 20 patterns each passed through `normalisePattern`), `repoFullNameSchema` (`owner/name`, reusing the owner and repository name schemas of src/lib/settings/schema.ts), and the exported types `RuleInput`, `RuleView` and `RuleSetView` as in contracts/run-panel-handoff.md
- [X] T007 [P] Add unit tests tests/unit/rules/limits.test.ts, tests/unit/rules/patterns.test.ts and tests/unit/rules/schema.test.ts: every limit at and one over its boundary, valid and each kind of invalid pattern (empty, absolute, drive letter, `..`, forbidden character, too long, backslashes normalised), overlap cases (either empty, shared, disjoint), title starting with `#` refused, text normalisation, empty example to `null`
- [X] T008 Add tests/integration/rules-migration.test.ts (pattern of tests/integration/pr-migration.test.ts): after migrate the four tables and indexes exist; names are unique ignoring case; deleting a set cascades to its rules and repositories; a severity outside the list is refused; `review_default` outside `ticked` is refused by the check; migrating twice changes nothing

**Checkpoint**: schema, migration and pure validation exist; the stories can start.

---

## Phase 3: User Story 1 - Keep my own review rules in rule sets (Priority: P1) 🎯 MVP

**Goal**: create, rename, duplicate, delete, enable and disable rule sets; add, edit and delete rules; everything saved locally.

**Independent Test**: create a set with three rules (one per severity, one file scope), rename, duplicate, disable the copy, delete the original, restart, and only the disabled copy with its three rules remains (spec US1).

### Tests for User Story 1 (write first, confirm they fail)

- [X] T009 [P] [US1] Write tests/integration/rules-store.test.ts for the CRUD part of src/server/rules/store.ts: create set (enabled, scope all, no rules), rename refused when taken ignoring case, enable and disable, duplicate (`Name (copy)`, then `Name (copy 2)`; independent rows; same enabled state and scope; version 1), delete cascades, add and edit and delete a rule, the 100-rule and 50-set limits, a stale `version` is refused with code `changed`, an unknown id answers not found
- [X] T010 [US1] Write tests/e2e/setup-rule-sets.spec.ts for US1 on the fixture stack (stateful, 1280 px, like tests/e2e/setup-repositories.spec.ts): empty state with its two actions, create a set, add a rule with a missing title and see the field error, add three rules, rename to a taken name and see the message, duplicate, disable the copy, delete with the inline confirmation naming the set and rule count, reload and see the copy only, leave the editor with unsaved changes and see the prompt

### Implementation for User Story 1

- [X] T011 [US1] Create src/server/rules/store.ts: `listRuleSets`, `getRuleSet`, `createRuleSet`, `renameRuleSet`, `setEnabled`, `duplicateRuleSet`, `deleteRuleSet`, `saveRule`, `deleteRule`, using Drizzle transactions and `version = version + 1 where version = expected`; return a closed result (`{ ok: true, ... } | { ok: false, code: "taken" | "limit" | "changed" | "not_found" | "invalid", message }`); duplicate copies the set, its rules and its repositories in one transaction
- [X] T012 [US1] Create src/server/rules/page.ts with `loadRuleSetsPage()` (list rows with name, rule count, scope summary, enabled) and `loadRuleSetEditor(id)` (set plus its rules in id order, or not found); both return plain serialisable shapes
- [X] T013 [US1] Create src/app/setup/rule-sets/actions.ts with `createRuleSet`, `renameRuleSet`, `setRuleSetEnabled`, `duplicateRuleSet`, `deleteRuleSet`, `saveRule`, `deleteRule` per contracts/setup-actions.md: Zod parse, the `guarded` pattern and `ActionResult` shape of src/app/setup/actions.ts (copy the small helper rather than importing across files if it is not exported; export it from actions.ts only if that is a one-line change), field-level `errors` for `saveRule`, `revalidatePath` of the Setup routes
- [X] T014 [P] [US1] Create src/components/sections/setup/rules/DeleteConfirm.tsx: a two-step inline control (button, then a `role="alert"` sentence naming the set and its rule count with Delete and Cancel), keyboard reachable, status by text and icon
- [X] T015 [P] [US1] Create src/components/sections/setup/rules/RuleSetForm.tsx (client): name `Input` with `Label` and error, enabled `Switch`; used for New rule set and rename
- [X] T016 [P] [US1] Create src/components/sections/setup/rules/RuleForm.tsx (client): title, severity `Select`, rationale `Textarea`, file scope (one pattern per line `Textarea`), good and bad example `Textarea` (mono font token), each with `Label`, `aria-describedby` error text and the character limit shown; an error summary linked to the first bad field; unsaved-changes guard (`beforeunload` plus in-app link guard)
- [X] T017 [US1] Create src/components/sections/setup/rules/RuleSetList.tsx (rows: name, rule count, scope summary, `Switch`, Duplicate, Delete via `DeleteConfirm`) and the empty state with one figure through `HairlineFigure` (reuse an existing figure from src/components/illustrations; read how src/components/sections/inbox/InboxState.tsx passes it) and the actions New rule set and Add a starter set (the latter rendered only after US4)
- [X] T018 [US1] Create src/app/setup/rule-sets/page.tsx (server, `connection()` and `instant = false` like src/app/setup/repositories/page.tsx; one `h1`; database-down state through `ServiceDownHelp`) and src/app/setup/rule-sets/[id]/page.tsx (editor: set header form, rule list, `RuleForm`, "Back to rule sets", not-found and "changed somewhere else" notices)
- [X] T019 [US1] Add `{ href: "/setup/rule-sets", label: "Rule sets" }` to src/lib/settings/sections.ts, add `"/setup/rule-sets"` to scripts/setup-pages.mjs, and make `/setup/rule-sets/[id]` keep the Rule sets nav item current (src/components/sections/setup/SetupNav.tsx: `pathname.startsWith(section.href)`); update tests/unit/tooling.test.ts expectations if it lists sections
- [X] T020 [US1] Seed one rule set with two rules in scripts/fixture-stack.ts (add `rule_sets, rule_set_repos, rules, model_settings` to the truncate list and insert after the fetch seed; none when `empty`), add the editor address of that set to the gate list (scripts/setup-pages.mjs gets an `SETUP_EXTRA_PAGES` export if `/setup/rule-sets/1` cannot be in `SETUP_PAGES` because of the sections check in tests/unit/tooling.test.ts) and to tests/e2e/helpers/views.ts
- [X] T021 [US1] Run the US1 tests until green (`npm run test:unit`, `npm run test:integration`, the e2e spec on the fixture stack)

### Page quality gates for User Story 1 (`/setup/rule-sets`, `/setup/rule-sets/[id]`)

- [X] T022 [US1] Run `npm run sloplint` on the fixture stack (zero FAIL; each REFLEX fixed or waived with a written reason) and `npm run check:hairline` (one figure, only on the empty state)
- [X] T023 [US1] (axe in both themes and no horizontal scroll at 320 to 1280 px come from the generic loops of tests/e2e/setup-pages.spec.ts, which now cover the list and the editor through SETUP_PAGES and SETUP_EXTRA_PAGES; the empty state has its own axe test in setup-rule-sets.spec.ts; the Tab order of that spec gained the Rule sets link) Check accessibility: extend tests/e2e/a11y.spec.ts, keyboard.spec.ts and responsive.spec.ts to the list (empty and filled) and the editor (axe zero violations in both themes, tab order, visible `:focus-visible`, field errors announced, the delete confirmation reachable and announced, no horizontal scroll at 375, 768, 1280 px, reduced motion)
- [X] T024 [US1] Add visual baselines (the plain page shots come from visual.spec.ts; the states are in tests/e2e/visual-setup-states.spec.ts) `rule-sets-empty`, `rule-sets-list`, `rule-set-editor` at 375, 768 and 1280 px in light and dark with `npm run test:visual:update` (tests/e2e/visual.spec.ts)

**Checkpoint**: personal rule sets work end to end.

---

## Phase 4: User Story 2 - Choose which Copilot models I can pick (Priority: P1)

**Goal**: list the models Copilot offers, tick the ones for the run panel, set the Review and Resolve defaults, flag what Copilot no longer offers.

**Independent Test**: with the canned list, tick two models, set different defaults, reload and see them kept; drop one ticked model from the list, reload and see it flagged (spec US2).

### Tests for User Story 2 (write first, confirm they fail)

- [X] T025 [P] [US2] Write tests/unit/models/settings.test.ts for src/lib/models/settings.ts: status per model (`ok`, `no_longer_offered`, `not_enabled`; nothing flagged when there is no stored list), `selectableModels`, `modelFor` for every branch (user choice selectable, default selectable, default flagged and fallback to none with `default_not_offered`, no default, `not_chosen`), save validation (default must be ticked, ticked must be offered and enabled, unticking a default refused)
- [X] T026 [P] [US2] Extend tests/ai/models.test.ts so `parseAcpModels` also returns `skipped` (the number of ids dropped for an unsafe name; the real `auto` duplicate is not counted as skipped), and add tests/ai/models-read.test.ts for src/server/models/read.ts using tests/support/fake-copilot-acp.mjs: success stores the list, two simultaneous reads run the process once (single-flight), timeout and malformed answer and "not signed in" return the plain message and store nothing, the child environment holds no GitHub or Copilot credential variable, the folder is an empty temp folder removed afterwards
- [X] T027 [P] [US2] Write tests/integration/models-store.test.ts: first load creates the singleton with empty ticks and no defaults, save choices round trip, a default outside `ticked` is refused, a model read changes only `last_list` and `listed_at`
- [X] T028 [US2] Write tests/e2e/setup-models.spec.ts on the fixture stack: stored state in the first HTML, the canned list after the read, tick two, two defaults, reload keeps them, a model removed from the canned list (override file, pattern of tests/e2e/setup-connections.spec.ts) is flagged and not offered as a default, a failing `copilot-models` entry shows the message with a link to Connections and keeps the stored list, "cannot run yet" line until both defaults are saved, `auto` shown once and labelled

### Implementation for User Story 2

- [X] T029 [US2] In src/lib/ai/models.ts add `skipped: number` to `ModelList` and count the ids dropped by `MODEL_NAME` in `parseAcpModels` (nothing else changes); update src/lib/ai/types.ts or the callers (`src/server/ai/copilot-models.ts`, scripts/ai-proof.ts) only where the type requires
- [X] T030 [P] [US2] Create src/lib/models/settings.ts (pure, no imports from `@/server`): `ModelSettingsView`, `modelStatus`, `selectableModels`, `modelFor`, `validateChoices` per contracts/run-panel-handoff.md and research.md R6
- [X] T031 [US2] Create src/server/models/store.ts: `loadModelSettings()` (insert the singleton on first use as `getSettings` does), `saveChoices`, `storeList`; re-validate every id with `MODEL_NAME`
- [X] T032 [US2] Create src/server/models/read.ts: `readModelList()` single-flight (a module-level in-flight promise that later callers join); real mode calls `listModels()` from src/server/ai/copilot-models.ts; fixture mode (`getRuntimeConfig().fixtureToolsPath`) runs the canned command `copilot-models` through `runCommand` and parses its stdout with `parseAcpModels`; failures map to `{ ok: false, message: failure.message, reason }`; on success call `storeList`; never log model text
- [X] T033 [US2] Add the canned entry `"copilot-models"` to tests/support/fixture-tools.json (the `session/new` result as a JSON string with `auto` twice, three ordinary models with usage classes, one with `copilotEnablement` not enabled) and make sure `fixtureRunner` matches it
- [X] T034 [US2] Create src/app/setup/models/actions.ts with `readModelList` and `saveModelChoices` per contracts/setup-actions.md (Zod, `guarded`, `ActionResult`; unticking a default refused with a message)
- [X] T035 [P] [US2] Create src/components/sections/setup/models/ModelRow.tsx (client: `Checkbox`, name, description, usage as reported, label badge `auto` or `custom provider` with text, status text plus icon, disabled with the reason when not enabled)
- [X] T036 [P] [US2] Create src/components/sections/setup/models/DefaultsForm.tsx (client: Review and Resolve `Select` limited to ticked, enabled, offered models; the "Use <current model> for both" suggestion; the "Review and Resolve cannot run yet" line)
- [X] T037 [US2] Create src/components/sections/setup/models/ModelsPanel.tsx (client): shows the stored state, calls `readModelList` on mount and on **Read again** (button disabled and "Reading…" status while pending), shows age, failure message with a link to `/setup/connections`, the "N models left out" note, the empty-list message; saves ticks and defaults through `saveModelChoices`
- [X] T038 [US2] Create src/app/setup/models/page.tsx (server, `connection()`, one `h1`, stored state in the first HTML, `ServiceDownHelp` when the database is down), add `{ href: "/setup/models", label: "Models" }` to src/lib/settings/sections.ts and `"/setup/models"` to scripts/setup-pages.mjs
- [X] T039 [US2] Create src/server/connections/copilot-status.ts with `copilotStatus()` (fixture stack: the existing `checkCopilot` of src/server/connections/copilot.ts; otherwise `checkCopilot()` of src/server/ai/copilot-check.ts mapped to `CopilotStatus`); extend `CopilotStatus` in src/lib/connections/tool-status.ts with `path` on `installed` and a `too_old` kind and give `copilotText` its words; switch src/app/setup/connections/page.tsx and the Check again action to it; extend tests/unit/connections-tools.test.ts for the new kind and wording
- [X] T040 [US2] Run the US2 tests until green (`npm run test:unit`, `npm run test:ai`, `npm run test:integration`, the e2e spec); then `npm run ai:proof models --live` once by hand and confirm the page shows the same models (no repository data is read) — live read ran: source acp, 8 models, default claude-sonnet-5.5, all enabled

### Page quality gates for User Story 2 (`/setup/models`)

- [X] T041 [US2] Run `npm run sloplint` (zero FAIL; REFLEX fixed or waived with a reason) and `npm run check:hairline` (no figure on this page)
- [X] T042 [US2] Check accessibility: extend a11y.spec.ts, keyboard.spec.ts and responsive.spec.ts to Models in each state (reading, list, flagged, failure, empty) with axe in both themes, `role="status"` for the read, keyboard operation of ticks and selects, no horizontal scroll at 375, 768, 1280 px, reduced motion
- [X] T043 [US2] Add visual baselines `models-list`, `models-flagged`, `models-failure` at 375, 768 and 1280 px in light and dark with `npm run test:visual:update`

**Checkpoint**: models can be chosen; features 007 and 008 can read ticks and defaults.

---

## Phase 5: User Story 3 - Scope per repository and the effective rules preview (Priority: P2)

**Goal**: all or selected repositories per set; a preview of exactly which sets and rules a run would use, with duplicate and severity-conflict flags.

**Independent Test**: one set for all, one for repository A, one disabled; preview A, B and an unknown repository and match the expected sets; plant a duplicate and a severity conflict and see both flagged (spec US3).

### Tests for User Story 3 (write first)

- [X] T044 [P] [US3] Write tests/unit/rules/conflicts.test.ts and tests/unit/rules/effective.test.ts: title normalisation (case, spaces, NFKC), duplicate vs severity conflict, same title with disjoint scopes not flagged, either scope empty flagged, rules inside one set, pairs capped at 50, used / left out (`off`, `other_repositories`), repository compared ignoring case, nothing applies, a table proving the preview result equals `effectiveRules` used for pre-ticking
- [X] T045 [US3] Extend tests/integration/rules-store.test.ts with scope: switch to `selected` needs 1 to 200 repositories, switching to `all` clears them, duplicate repositories ignoring case collapse, the "not currently seen" flag comes from `known_repositories`; and write the US3 part of tests/e2e/setup-rule-sets.spec.ts (scope editor, preview for A, B and a typed unknown repository, flags with links, the fixed sentence "Compared by title and file scope only.")

### Implementation for User Story 3

- [X] T046 [P] [US3] Create src/lib/rules/conflicts.ts (`normaliseTitle`, `findConflicts(rules)` per research.md R4) and src/lib/rules/effective.ts (`effectiveRules`, `RuleSetView` consumers) as pure functions per contracts/run-panel-handoff.md
- [X] T047 [US3] Extend src/server/rules/store.ts with `setScope` (transactional, version checked, Rule P1) and src/server/rules/page.ts with `loadRuleSetViews()` (all sets and rules, repositories as `owner/name`, each repository tagged seen or not from `known_repositories`) and `loadPreviewRepositories()` (known repositories for the chooser)
- [X] T048 [US3] Add `setRuleSetScope` and `previewEffectiveRules` to src/app/setup/rule-sets/actions.ts per contracts/setup-actions.md
- [X] T049 [P] [US3] Create src/components/sections/setup/rules/ScopeEditor.tsx (client; all or selected; picker from known repositories with a type-in `owner/name` field, modelled on src/components/sections/setup/RepoPicker.tsx and AddByName.tsx; count shown; "not currently seen" marker; none selected refused with a message) and use it in the editor page and the list row summary
- [X] T050 [P] [US3] Create src/components/sections/setup/rules/EffectivePreview.tsx (client: repository chooser, blocks Used, Left out with reason, Flags with the two linked rules, the fixed comparison sentence, the "No rules apply" sentence) and place it on src/app/setup/rule-sets/page.tsx
- [X] T051 [US3] Run the US3 tests until green; then run `npm run sloplint`, extend a11y/keyboard/responsive specs to the scope editor and preview, and add visual baselines `rule-sets-preview` and `rule-set-scope` at 375, 768 and 1280 px in light and dark

**Checkpoint**: the preview matches what a run would use.

---

## Phase 6: User Story 4 - Start from a starter rule set (Priority: P2)

**Goal**: add one of four starter sets as an independent, editable copy.

**Independent Test**: add the TypeScript starter, edit a rule, add it again; two independent copies exist (spec US4).

- [X] T052 [P] [US4] Write tests/unit/rules/starters.test.ts: four starters (`general`, `typescript`, `groovy-katalon`, `security`) each with 5 to 8 rules that all pass `ruleInputSchema`, unique keys and names, no URL, no `owner/name`-shaped text and no account-like handle in any text
- [X] T053 [P] [US4] Create src/lib/rules/starters.ts with the four starter sets as typed data: short English rules with a one-sentence rationale, a severity, a file scope where it makes sense (`**/*.ts`, `**/*.groovy`), and at most one short good and one short bad example; nothing taken from real repositories
- [X] T054 [US4] Add `addStarter(key)` to src/server/rules/store.ts (one transaction, name from the starter, `Name (2)` and so on until unique, enabled, scope all) and `addStarterSet` to src/app/setup/rule-sets/actions.ts; extend tests/integration/rules-store.test.ts (adds a normal set, a second add is independent and distinctly named, an unknown key refused)
- [X] T055 [US4] Create src/components/sections/setup/rules/StarterPicker.tsx (client: the four starters with description and rule count, expandable to read their rules as plain text, **Add** per starter) and wire the **Add a starter set** action in the list and the empty state of src/components/sections/setup/rules/RuleSetList.tsx
- [X] T056 [US4] Write the US4 part of tests/e2e/setup-rule-sets.spec.ts (empty state to starter in at most three interactions, edit one rule, add again, two copies, the second unchanged), run `npm run sloplint`, extend a11y and responsive specs to the picker, and add visual baseline `rule-sets-starters` at 375, 768 and 1280 px in light and dark

**Checkpoint**: an empty Setup becomes a working rule library in a few clicks.

---

## Phase 7: User Story 5 - Export to Markdown and import back (Priority: P3)

**Goal**: one plain Markdown file per rule set, lossless on a round trip, validated on import.

**Independent Test**: export a set with every field and awkward text, delete it, import: identical; import a file with a broken rule: nothing created (spec US5).

### Tests for User Story 5 (write first)

- [X] T057 [P] [US5] Write tests/unit/rules/markdown.test.ts for src/lib/rules/markdown.ts per contracts/rule-set-file.md: round trip of every severity, patterns, awkward characters, a rationale with `#` and `\#` and `## fake rule` lines, examples containing three and four backticks, an empty set, CRLF input; each refusal with its `where` (no header, version, missing or bad severity, bad pattern, long title, duplicate example heading, unclosed fence, NUL byte, over 256 KiB, over 100 rules); unknown header key and unknown field give warnings; HTML and Markdown markup is kept as text and nothing is evaluated
- [X] T058 [US5] Extend tests/integration/rules-store.test.ts with import (all or nothing in one transaction, never overwrites, a taken name gets the suggested `Name (2)`, imported set enabled with scope all) and write the US5 part of tests/e2e/setup-rule-sets.spec.ts (export download content, import preview with warnings, import, broken file names the line and creates nothing)

### Implementation for User Story 5

- [X] T059 [US5] Create src/lib/rules/markdown.ts with `exportRuleSet(set): string` and `parseRuleSetFile(text): { ok: true; name; rules; warnings } | { ok: false; problems: { where; message }[] }` exactly per contracts/rule-set-file.md (pure, no I/O, no dependency); values go through `ruleInputSchema` so imported rules obey the same limits
- [X] T060 [US5] Create src/app/setup/rule-sets/[id]/export/route.ts (`GET` only, loads the set, returns `exportRuleSet` with `text/markdown; charset=utf-8`, `Content-Disposition: attachment` with an ASCII slug of the name, `Cache-Control: no-store`, 404 for an unknown id) and add the Export link to src/components/sections/setup/rules/RuleSetList.tsx
- [X] T061 [US5] Add `importRuleSet(parsed, name)` to src/server/rules/store.ts and `previewRuleSetFile` and `importRuleSetFile` to src/app/setup/rule-sets/actions.ts (parse on the server both times; refuse text over 256 KiB before parsing; suggested name `Name (2)` when taken)
- [X] T062 [US5] Create src/components/sections/setup/rules/ImportForm.tsx (client: file input, reads the file as text and refuses over 256 KiB before sending, preview card with set name, rule count and warnings, name field prefilled with the suggestion, **Import** and **Cancel**, problems listed as "Line N, rule 'X': message") and place it on src/app/setup/rule-sets/page.tsx
- [X] T063 [US5] Run the US5 tests until green; run `npm run sloplint`, extend a11y/keyboard/responsive specs to the import flow (preview and problem states), and add visual baselines `rule-sets-import-preview` and `rule-sets-import-error` at 375, 768 and 1280 px in light and dark

**Checkpoint**: rule sets can be kept and handed over by hand.

---

## Phase 8: Polish and cross-cutting

- [X] T064 [P] Write tests/unit/rules/handoff.test.ts proving the surface of contracts/run-panel-handoff.md: `effectiveRules`, `RuleSetView`, `selectableModels` and `modelFor` are importable from `src/lib/` without any `@/server` import (extend tests/unit/eslint-boundary.test.ts if it lists boundaries) and behave as the contract says
- [X] T065 [P] Update docs/product.md in this pull request (FR-028): close open question 11 by stating the format decision (plain Markdown with a small header block, format version 1, in specs/006-setup-rules-models/contracts/rule-set-file.md), make 6.4 say that Rule sets and Models are delivered (examples are one good and one bad per rule, conflicts are a deterministic title and file-scope check, models are read by Copilot on open and on Read again), mark roadmap row 006 as delivered where the other rows show status, and add a decision row D19 for the three choices of this feature
- [X] T066 (no change needed: the two files already say the same, and the new code adds no rule) Add `.claude/CLAUDE.md` and `.github/copilot-instructions.md` changes only if a rule of this feature needs one; otherwise record "no change" in the pull request description (Constitution IX keeps the two files identical)
- [X] T067 (part A ran as `npm run verify` steps and the full e2e; part B, the live model read, was not run) Run the whole of quickstart.md part A on the fixture stack and note any divergence in quickstart.md; run part B once by hand if Copilot CLI is installed
- [X] T068 Re-run the page gates over all three pages after the last story (`npm run sloplint`, `npm run check:hairline`, `npm run perf`, `npm run test:visual`, axe in both themes) and fix what the later stories broke
- [X] T069 (every step of verify passed on its own: typecheck, lint, tokens, contrast, hairline, unit, ai, integration, build, bundle, e2e, perf, sloplint; `format:check` still lists 15 older files whose line endings Windows changed, none of them from this feature; one unit test, repos-folder "scans at most 500 directories", timed out once under load and passed alone) Run `npm run verify` (typecheck, lint, format, tokens, contrast, hairline, unit, ai, build, bundle, e2e, perf, sloplint) until green; confirm `git diff` has no token value, no real GitHub text, no real repository or account name, no change to `src/styles/tokens.css` or `design.md`, and `package.json` has no new dependency; re-read the Constitution Check in plan.md against the final diff and update it if anything differs

---

## Dependencies and order

- Phase 1 and 2 first; T003 needs T002; T008 needs T003; T004 to T007 are parallel with the database work.
- **US1** needs Phase 2. **US2** needs only T002 and T003 (different tables and routes), so US1 and US2 can run in parallel; the two `SETUP_SECTIONS` and `setup-pages.mjs` edits (T019, T038) must be done one after the other, and both stories edit tests/e2e/a11y.spec.ts, keyboard.spec.ts, responsive.spec.ts and visual.spec.ts, so their gate tasks are not parallel.
- **US3** needs US1 (store, pages) and T005. **US4** needs US1. **US5** needs US1; US3, US4 and US5 are independent of one another but all edit `rule-sets/actions.ts`, the store, `RuleSetList.tsx` and the rule-sets page, so do them one after the other.
- Polish last.

## Parallel examples

- Phase 2: T004, T005, T006 together, then T007.
- US1 tests T009 with the component tasks T014, T015, T016 once T011 to T013 exist.
- US2: T025, T026, T027 together; T030, T035, T036 together.
- US3: T044 with T046; T049 with T050.

## Implementation strategy

1. MVP = Phase 1, Phase 2 and US1 (a usable personal rule library), shippable alone.
2. US2 next (models), because features 007 and 008 cannot start a run without it.
3. Then US3, US4, US5 in that order; each leaves the pages working and gated.
4. Commit per story with a message that names the story; the pull request is opened and merged only by the user.
