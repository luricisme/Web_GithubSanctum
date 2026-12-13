# Implementation Plan: Setup: Rule Sets and Models

**Branch**: `006-setup-rules-models` | **Date**: 2026-12-13 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/006-setup-rules-models/spec.md`

## Summary

Add two sections to the Setup page. **Rule sets** keeps my personal review rules (create, rename,
duplicate, delete, switch on or off; rules with title, severity, rationale, file scope and one good
and one bad example; scope to all or selected repositories; starter sets; Markdown import and
export; an effective-rules preview with a deterministic duplicate and severity-conflict check).
**Models** shows the models Copilot CLI offers, lets me tick the ones the run panel may show, and
set a Review default and a Resolve default. Nothing is written to GitHub or git; the only Copilot
call lists models.

Seven decisions shape the design (details in [research.md](./research.md)):

1. **Everything is built on what 003 and 005 already provide.** The model list reuses 005's
   `listModels()` and `parseAcpModels`; the Setup shell, `SETUP_SECTIONS`, server-action pattern,
   `known_repositories` and `RepoPicker`-style pickers are reused. No new dependency (R1).
2. **One migration, `0003_rules_models`**, adds `rule_sets`, `rule_set_repos`, `rules` and a
   singleton `model_settings`. Order is the row id (no reordering in v1); names are unique ignoring
   case; edits carry a `version` so two tabs cannot silently overwrite each other (R2).
3. **The effective-rules computation is one pure function** used by the preview now and by the run
   panel of 007 and 008 later, so the preview cannot drift from a run (SC-004, R3).
4. **Conflicts are deterministic**: same normalised title and overlapping file scope; duplicate when
   severities match, severity conflict when they differ. No AI (clarification of 2026-12-13, R4).
5. **A rule set file is plain Markdown with a small header**, lossless on a round trip, including
   rationale lines that start with `#` (escaped) and examples that contain code fences (R5).
6. **The model list is read on open and on "Read again", single-flight on the server**, from the
   real Copilot CLI or, in the fixture stack, from a canned entry; the last good list, the ticks and
   the defaults are stored, and flags are computed from the stored list (R6).
7. **Connections starts using the same resolved Copilot executable as runs** (follow-up 7 of the 005
   decision record), through a new thin `copilot-status` module; 003's own check stays for the
   fixture stack (R7).

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (`.nvmrc`)

**Primary Dependencies**: Next.js 16.5 (App Router, server components, server actions, a route
handler for export), React 19, Tailwind v4, shadcn/ui, Zod 4, Drizzle ORM + `postgres`. **No new
runtime dependency.** shadcn component added: `textarea` (`input`, `label`, `checkbox`, `switch`,
`select`, `button`, `badge`, `skeleton` exist).

**Storage**: Local PostgreSQL via Drizzle. One versioned migration `0003_rules_models` adds four
tables ([data-model.md](./data-model.md)). No credential is stored.

**Testing**: Vitest `unit` (limits, patterns, conflicts, effective rules, Markdown format, starter
sets, model status and fallback), Vitest `ai` (the existing project: model list with the fake ACP
process, single-flight, scrubbed environment), Vitest `integration` on real PostgreSQL (stores,
actions, migration, concurrency), Playwright e2e on the fixture stack with axe in both themes,
visual baselines, Lighthouse CI, Hallmark sloplint ([quickstart.md](./quickstart.md)).

**Target Platform**: Web (mobile-first; 375 / 768 / 1280 px); runs locally on Windows.

**Project Type**: web-application (one Next.js app).

**Performance Goals**: LCP < 2.5 s, CLS < 0.1, INP < 200 ms (constitution VII). The Models page
sends the stored state in its first HTML; the 4 to 5 s Copilot read never blocks it. The effective
preview is computed on the server from at most 50 sets and answers in well under a second.

**Constraints**: Copilot CLI is started only by the model read, with the 005 safety flags, in an
empty temporary folder, with the 30 s quick limit; at most one read at a time. Rule text, set names,
model names and imported files are untrusted and shown as plain text. Import files are at most
256 KiB. Limits per [data-model.md](./data-model.md).

**Scale/Scope**: One user; up to 50 rule sets, 100 rules each, 200 selected repositories per set,
a model list of at most 500 entries.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: unchanged.*

Source: `.specify/memory/constitution.md` (v1.4.0).

- [x] **I. Spec first**: PASS. spec.md and this plan exist; no design decision is made in code only.
  Tokens and `design.md` are not changed.
- [x] **II. Single UI foundation**: PASS. Tailwind + shadcn only. Sourcing order: project components
  first (`Button`, `Input`, `Label`, `Checkbox`, `Switch`, `Select`, `Badge`, `Skeleton`, the Setup
  panels and `ConnectionRow`/`StatusNote` patterns); `textarea` comes from the shadcn registry; 21st
  MCP is not used (it needs a browser sign-in this session does not have); the rest is custom with
  project tokens.
- [x] **III. Tokens**: PASS. Only existing tokens (see UI Plan); no new token, no hex, font or size
  literal.
- [x] **IV. Hallmark gate**: PASS (planned). Two new pages (`/setup/rule-sets`, `/setup/models`) and
  the rule-set editor route are added to the sloplint gate page list; zero FAIL required;
  `/hallmark audit` on the three before review.
- [x] **V. Hairline**: PASS. Only the empty state of Rule sets uses one figure, through the existing
  `HairlineFigure` wrapper. Models, the editor, the preview and the import flow have none.
- [x] **VI. Accessibility**: PASS (planned). Labels on every field, errors tied to fields with
  `aria-describedby`, `:focus-visible`, the inline delete confirmation is announced (`role="alert"`),
  status never by colour alone, `prefers-reduced-motion` respected (no new animation). axe in both
  themes on all three pages.
- [x] **VII. Responsive & performance**: PASS (planned). Mobile-first, verified at 375/768/1280;
  pages added to the responsive, visual and Lighthouse lists; no whole-library import.
- [x] **VIII. Quality & testing**: PASS (planned). Every user story has tests (table in
  [quickstart.md](./quickstart.md)); TS strict, lint and format in CI.
- [x] **IX. Agents & tooling**: PASS. `.mcp.json` and `.vscode/mcp.json` unchanged; no secrets; no
  component API guessed (shadcn `textarea` read from the CLI output, existing components read from the
  repository).
- [x] **X. Spec Kit integration**: PASS. spec.md has Experience & Feel and Safety & Permissions; this
  plan has the UI Plan; tasks.md will end each page with the sloplint, accessibility and
  visual-regression tasks.
- [x] **XI. Human in the loop**: PASS (N/A for GitHub and git writes: none). Local destructive or
  outside-sourced writes are previewed or confirmed: delete names the set and its rule count, import
  shows a preview before creating, starter sets can be read before adding. Nothing is posted or
  pushed; no audit entry is required.
- [x] **XII. Safe AI & git execution**: PASS. The only Copilot call is the 005 `listModels()`:
  one resolved absolute executable (path and version are shown in Connections), argument array, the
  005 safety flags, a time limit with tree kill, an empty temporary folder with no repository content
  (the narrow exception added to XII in 1.4.0, so no Complexity Tracking entry), no trust or
  allow-all flag, no prompt, output validated by the Zod schema in `parseAcpModels`. No git, no
  worktree, no push, no quick check here. Rule text is untrusted: stored and shown as plain text;
  prompt-injection handling is 007's job and is recorded in the hand-off contract.
- [x] **XIII. Local-first data & credentials**: PASS. Data in local PostgreSQL through Drizzle with a
  documented schema and a versioned migration; no credential in the browser, database or repository;
  the model read runs with the scrubbed child environment already built into `spawnSafe`; no token
  reaches Copilot. `.env.example` unchanged.
- [x] **XIV. GitHub integration contracts**: N/A. No GitHub access is added (the repository list
  comes from 003's stored `known_repositories`).
- [x] **XV. Test data isolation**: PASS. Automated tests use the fake ACP process, the canned fixture
  tools table and fixture data only; no live GitHub or Copilot call is part of any test; the
  optional live proof reuses `npm run ai:proof models --live`, which reads no repository data;
  fixtures and the starter sets contain no real repository names, PR text or accounts.

## UI Plan

| Component / Page | Source | Tokens used | Hairline? |
|------------------|--------|-------------|-----------|
| `SETUP_SECTIONS` + `SetupNav` (two entries added) | project | existing nav tokens | no |
| `RuleSetsPage` (`/setup/rule-sets`, server): list, preview, starters, import | project panel pattern (`RepositoriesPanel`) | `--color-ink`, `--color-muted`, `--color-rule`, `--color-paper-2` | empty state only, through `HairlineFigure` |
| `RuleSetList` + `RuleSetRow` (name, count, scope, on/off `Switch`, Duplicate, Export, Delete) | project (`Switch`, `Button`, `Badge`) | `--color-rule`, `--color-focus` | no |
| `RuleSetForm` (name, enabled, `ScopeEditor`) | project (`Input`, `Label`, `Select`, `Checkbox`) | same | no |
| `ScopeEditor` (all / selected; picker from known repositories; add by `owner/name`) | project, modelled on `RepoPicker` and `AddByName` | same | no |
| `RulesEditor` + `RuleForm` (`/setup/rule-sets/[id]`, client for the form) | project + shadcn `textarea` (added) | same, mono font token for examples | no |
| `DeleteConfirm` (inline, two-step, names the set and its rule count) | custom | `--color-ci-failing*` as text + icon, not colour alone | no |
| `EffectivePreview` (repository chooser, used / left out / flagged) | custom | `--color-ci-pending*` for flags as text + icon, `--color-rule` | no |
| `StarterPicker` (four starters, read before adding) | custom | `--color-rule`, `--color-paper-2` | no |
| `ImportForm` (file input, preview with warnings, confirm) | project (`Input`, `Button`) | `--color-ci-pending*` for warnings | no |
| `ModelsPanel` (client: reads on mount, Read again) | project panel pattern | existing | no |
| `ModelRow` (tick, name, description, usage, label, flag) | project (`Checkbox`, `Badge`) | `--color-label-*` badges | no |
| `DefaultsForm` (Review and Resolve `Select`s limited to ticked models) | project (`Select`, `Label`) | existing | no |
| `StatusNote` / `ServiceDownHelp` (reused for errors and database down) | project | existing | no |

**Tools & MCP servers used**: shadcn CLI (`textarea`), Hallmark (sloplint gate, `/hallmark audit`),
Drizzle Kit (migration), Playwright (e2e, axe, visual), Lighthouse CI. 21st MCP: not used.

## Project Structure

### Documentation (this feature)

```text
specs/006-setup-rules-models/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1 to R9
├── data-model.md        # Phase 1: tables, limits, rules
├── quickstart.md        # Phase 1: validation guide and test table
├── contracts/
│   ├── setup-actions.md        # server actions, route, states of the two pages
│   ├── rule-set-file.md        # the Markdown format (also closes product open question 11)
│   └── run-panel-handoff.md    # what 007 and 008 read from this feature
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
drizzle/0003_rules_models.sql                      # generated by drizzle-kit, reviewed
src/server/db/schema.ts                            # + ruleSets, ruleSetRepos, rules, modelSettings
src/lib/rules/
├── limits.ts            # name, title, text, pattern, count and file-size limits
├── schema.ts            # Zod for rule set and rule input, severity list
├── patterns.ts          # validate and normalise a file-scope pattern
├── conflicts.ts         # normalised title, scope overlap, duplicate / severity conflict
├── effective.ts         # effectiveRules(sets, repo): used, left out, conflicts (pure)
├── markdown.ts          # exportRuleSet, parseRuleSetFile (pure)
└── starters.ts          # the four starter sets (data)
src/lib/models/
└── settings.ts          # pure: model status (ok / flagged / not enabled), selectable list, fallback
src/lib/settings/sections.ts                       # + Rule sets, Models
src/lib/ai/models.ts                               # parseAcpModels also reports how many ids it left out
src/server/rules/
├── store.ts             # CRUD, duplicate, scope, version check
└── page.ts              # loaders for the list, editor and preview (joins known_repositories)
src/server/models/
├── store.ts             # model_settings read and write
└── read.ts              # single-flight read: real listModels(), or the canned entry in the fixture stack
src/server/connections/copilot-status.ts           # Connections row on the resolved executable (R7)
src/app/setup/rule-sets/actions.ts                  # server actions (Zod in, ActionResult out)
src/app/setup/models/actions.ts
src/app/setup/rule-sets/page.tsx
src/app/setup/rule-sets/[id]/page.tsx
src/app/setup/rule-sets/[id]/export/route.ts       # GET: the Markdown file
src/app/setup/models/page.tsx
src/components/ui/textarea.tsx                     # shadcn
src/components/sections/setup/rules/               # RuleSetList, RuleSetForm, ScopeEditor, RuleForm,
                                                   #   DeleteConfirm, EffectivePreview, StarterPicker, ImportForm
src/components/sections/setup/models/             # ModelsPanel, ModelRow, DefaultsForm

tests/unit/rules/*.test.ts  tests/unit/models/*.test.ts  tests/ai/models-read.test.ts
tests/integration/rules-store.test.ts  models-store.test.ts  rules-migration.test.ts
tests/e2e/setup-rule-sets.spec.ts  setup-models.spec.ts
tests/support/fixture-tools.json                   # + "copilot-models" canned entry
```

**Structure Decision**: the existing single Next.js app. Pure logic in `src/lib/` (importable by the
run panel of 007 and 008 and by unit tests without a database), database and process code in
`src/server/`, one new section per route under `src/app/setup/`, components under
`src/components/sections/setup/`, as 003 laid it out.

## Complexity Tracking

No Constitution Check item is a violation, and no dependency is added. The empty-temporary-folder
Copilot call that the 005 plan had to justify is now the explicit exception in XII (1.4.0).
