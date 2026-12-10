# Implementation Plan: Design Foundation

**Branch**: `002-design-foundation` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-design-foundation/spec.md`

## Summary

Create the locked design system (one `tokens.css` with light and dark values, plus a root
`design.md`), the base components built on it, and a mock PR inbox on the home page that runs on
bundled sample data. Every inbox state (loading, four empty reasons, fetch failed) has its own
address. Three new automated checks protect the system: a contrast check, a raw-value check and a
Hairline-count check. The visual, accessibility, performance and Hallmark checks from Feature 001
are extended to cover the inbox and its states.

Five decisions shape the design (details in [research.md](./research.md)):

1. **Direction first, tokens second.** Hallmark proposes 2–3 directions and the user picks one
   before `tokens.css` exists (spec Clarifications). The plan fixes the *names and roles* of the
   tokens ([contracts/tokens.md](./contracts/tokens.md)); the picked direction supplies the
   *values*. So tasks split into a part that needs no direction (checks, sample data, state
   routing, component structure) and a part that waits for the pick.
2. **Theme is CSS only.** Dark values live in a `prefers-color-scheme: dark` block and
   `color-scheme: light dark` is set on `:root`. No script, no stored preference, no flash.
3. **States are a query parameter on `/`.** `/?state=loading` and its five siblings render the
   same inbox component tree with a forced state. One page, one component tree, and 003 only
   replaces the forced state with a real one ([contracts/inbox-states.md](./contracts/inbox-states.md)).
4. **The new checks are npm scripts inside existing CI jobs.** Contrast, raw-value and Hairline
   checks run in the `static` job, and their unit tests run in `unit`. `ci-gate` needs no new
   entry, because no job is added.
5. **The sample clock is fixed.** Relative times ("3 h ago") are computed from a constant
   reference time, so screenshots never change from one day to the next.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (`.nvmrc`)

**Primary Dependencies**: Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui (initialised
in this feature, see Constitution Check II), Zod 4 (sample-data schema), `next/font/local`
(self-hosted fonts). Radix primitives arrive only through shadcn components. No new runtime
dependency is planned beyond what `shadcn add` writes; the Hairline figure ships as vendored source
(see research R6). Octokit stays deferred to 003.

**Storage**: N/A. Sample data is a bundled TypeScript module; nothing is stored or read from
PostgreSQL, and no network request is made by the inbox (spec FR-016, FR-017).

**Testing**: Vitest `unit` project (filter/sort/search logic, sample-data schema, contrast maths,
raw-value scanner), Playwright (e2e for the inbox flows and state addresses, axe in both themes,
visual baselines at 375/768/1280 px, forced-colors and reduced-motion emulation), Lighthouse CI,
Hallmark sloplint with `--render`.

**Target Platform**: Web, run locally; CI on GitHub Actions as in Feature 001.

**Project Type**: web-application (single Next.js project at the repository root)

**Performance Goals**: LCP < 2.5 s, CLS < 0.1, INP < 200 ms on `/` and on `/?state=empty-none`
(the page with the figure). Loading state reserves its final layout (FR-020).

**Constraints**: No secrets, no network, no database needed to build, run or test (FR-016, SC-009).
No raw color, font, size or spacing value outside `tokens.css` (FR-009). Fonts self-hosted with
metric-matched fallbacks. No horizontal scroll at 375 px (FR-023).

**Scale/Scope**: One screen, 7 views (default + 6 states), ≥ 24 sample PRs, ~9 base components,
1 figure, 3 new check scripts.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Source: `.specify/memory/constitution.md` (v1.2.0).

- [x] **I. Spec first**: PASS. `spec.md` (clarified) and this plan exist before any code. The
  design decisions are recorded in `tokens.css` and `design.md`, which this feature creates.
- [x] **II. Single UI foundation**: PASS. `shadcn init` runs in this feature (Feature 001 deferred
  it so no second set of raw values could appear before `tokens.css` existed). Its generated
  variable block is rewritten to reference tokens only (research R2). Sourcing order for each
  component is in the UI Plan below. The 21st MCP is not signed in this session, so 21st is skipped
  and the reason is recorded; components that need it fall to "custom with project tokens"
  until the user signs in.
- [x] **III. Tokens**: PASS. This is the dedicated spec that creates `tokens.css` and `design.md`.
  Values appear only in `tokens.css`; the raw-value check (FR-009) enforces it from this feature on.
- [x] **IV. Hallmark gate**: PASS (planned). The gate wrapper is extended to every inbox view;
  zero FAIL; every REFLEX fixed or waived with a reason; the two 001 waivers in `globals.css` are
  removed because this feature removes their cause. Hallmark builds the tokens and is not allowed
  to alter them once locked.
- [x] **V. Hairline**: PASS. One figure, only on the four empty states, one per screen, through
  `components/illustrations/HairlineFigure`, token colors, lazy-loaded, static under reduced
  motion. A script checks that no other file renders a figure ([contracts/ci-checks.md](./contracts/ci-checks.md)).
- [x] **VI. Accessibility**: PASS (planned). WCAG 2.2 AA, visible `:focus-visible`, labelled
  controls, arrow keys on tabs, forced-colors support, reduced-motion fallbacks, axe on every view
  in both themes.
- [x] **VII. Responsive & performance**: PASS (planned). Mobile-first; 375/768/1280 px baselines;
  Lighthouse CI covers `/` and the empty state. The INP test from 001 gains an inbox interaction.
  No whole-library imports.
- [x] **VIII. Quality & testing**: PASS (planned). Every user story has e2e acceptance tests;
  the logic (filter, search, sort, hide drafts) has unit tests; strict TypeScript, lint and format
  stay in CI.
- [x] **IX. Agents & tooling**: PASS. No secret is added. `.mcp.json` and `.vscode/mcp.json` are
  not changed. Component props are verified against the source that `shadcn add` writes into the
  repo, not guessed. 21st MCP needs browser OAuth that this session cannot perform (recorded in R2).
- [x] **X. Spec Kit integration**: PASS. The spec has "Experience & Feel". This plan has "UI Plan".
  `tasks.md` will end the page with the quality-gate tasks. "Safety & Permissions" is not needed:
  no GitHub or git write, no Copilot CLI.
- [x] **XI. Human in the loop**: N/A. No GitHub or git write. Refresh, "open in app" and "open on
  GitHub" only show a notice.
- [x] **XII. Safe AI & git execution**: N/A. No Copilot CLI, no git operation.
- [x] **XIII. Local-first data & credentials**: PASS. No credential is read or written, nothing is
  stored. No database table is added, so no migration.
- [x] **XIV. GitHub integration contracts**: N/A. No GitHub access; sample data is fictional and
  validated by a Zod schema that 003 will reuse as the shape of the real model.

**Post-design re-check (after Phase 1)**: all items unchanged. No violation; Complexity Tracking
is empty. Two items carry a follow-up that the design makes visible, not a violation:

- II depends on the user signing in to 21st if they want it used; the plan works without it.
- V depends on the Hairline kernel being vendorable without a new dependency (R6). If it is not,
  the dependency is added and the bundle-size check in `quickstart.md` decides whether to keep it.

## UI Plan

| Component / Page | Source | Tokens used | Hairline? |
|------------------|--------|-------------|-----------|
| `Tabs` (My PRs, Awaiting my review) | shadcn `tabs` (21st: not signed in) | `--color-paper-2`, `--color-ink`, `--color-accent`, `--color-focus`, `--radius-*` | no |
| `Button` (Refresh, open in app, open on GitHub) | shadcn `button` | `--color-accent`, `--color-accent-ink`, `--color-focus`, `--radius-*`, motion tokens | no |
| `Input` (search) | shadcn `input` | `--color-rule`, `--color-ink`, `--color-focus` | no |
| `Select` (sort) | shadcn `select` | `--color-paper-2`, `--color-rule`, `--shadow-*` | no |
| `Switch` (hide drafts) | shadcn `switch` | `--color-accent`, `--color-rule` | no |
| `Badge` (draft, new, new changes since my review; CI; review) | shadcn `badge`, variants added per role | role tokens (`--color-ci-*`, `--color-review-*`, `--color-label-*`) | no |
| `Tooltip` (full values, exact times) | shadcn `tooltip` | `--color-paper-3`, `--color-ink`, `--shadow-*` | no |
| `Skeleton` (loading rows) | shadcn `skeleton`, motion off under reduced motion | `--color-paper-3` | no |
| `PrRow` | custom, project tokens | spacing, type, role tokens; no raw values | no |
| `InboxHeader` (title, sample-data marker, last fetched, Refresh) | custom | type and spacing tokens | no |
| `InboxToolbar` (search, sort, hide drafts) | custom, composes `Input`, `Select`, `Switch` | spacing tokens | no |
| `InboxState` (loading, 4 × empty, failed) | custom | type and spacing tokens | **yes, on the 4 empty states** |
| `HairlineFigure` | custom (the single wrapper, constitution V) | `currentColor` and `--color-ink-2`, `--color-accent` | the wrapper itself |
| `NoticeToast` ("not available yet") | shadcn `sonner` if its tokens map cleanly, otherwise an inline status message (R7) | `--color-paper-3`, `--color-ink` | no |

**Tools & MCP servers used**: Hallmark (direction proposals, scaffold, "lock the system",
sloplint), `hairline-create` (the figure), shadcn CLI (components), Playwright (e2e, axe, visual),
Lighthouse CI. 21st MCP: not used (not signed in).

## Project Structure

### Documentation (this feature)

```text
specs/002-design-foundation/
├── plan.md                 # This file
├── research.md             # Phase 0
├── data-model.md           # Phase 1
├── quickstart.md           # Phase 1
├── contracts/
│   ├── tokens.md           # Token names, roles, theme mechanism, shadcn mapping
│   ├── inbox-states.md     # State addresses and what each renders
│   ├── hairline-figure.md  # The single wrapper's props and rules
│   └── ci-checks.md        # The three new checks and the extended ones
├── checklists/requirements.md
└── tasks.md                # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
design.md                              # NEW: locked system, written by Hallmark from tokens.css
components.json                        # NEW: shadcn config (CSS variables on, base color unused)
src/
├── app/
│   ├── globals.css                    # CHANGED: imports tokens + Tailwind @theme mapping; 001 waivers removed
│   ├── layout.tsx                     # CHANGED: fonts via next/font/local, <html lang> kept
│   └── page.tsx                       # CHANGED: parses ?state, renders <InboxScreen>
├── styles/
│   ├── tokens.css                     # NEW: source of truth, :root + dark block
│   └── contrast-pairs.json            # NEW: foreground/background pairs the contrast check reads
├── fonts/                             # NEW: self-hosted font files (open license), loaded in layout.tsx
├── components/
│   ├── ui/                            # NEW: shadcn components, edited to reference tokens only
│   ├── sections/inbox/                # NEW: InboxScreen, InboxHeader, InboxToolbar, PrRow, InboxState
│   └── illustrations/
│       └── HairlineFigure.tsx         # NEW: the single wrapper (lazy, token colors, reduced-motion safe)
└── lib/inbox/                         # NEW: pure logic, no React
    ├── schema.ts                      # Zod schema for a sample PR (003 reuses it)
    ├── sample-data.ts                 # ≥ 12 PRs per tab, fixed reference time
    ├── state.ts                       # InboxState enum and ?state parsing
    └── query.ts                       # filter, search, sort, hide drafts

scripts/
├── check-tokens.mjs                   # NEW: raw-value scan (FR-009)
├── check-contrast.mjs                 # NEW: AA contrast for both themes (FR-008)
├── check-hairline.mjs                 # NEW: only the wrapper renders a figure (constitution V)
└── sloplint-gate.mjs                  # CHANGED: loops over every inbox view

tests/
├── unit/                              # NEW tests: query, schema, state, contrast maths, scanners
└── e2e/
    ├── inbox.spec.ts                  # NEW: tabs, filter, search, sort, hide drafts, notices
    ├── states.spec.ts                 # NEW: each address renders its state, figure count
    ├── a11y.spec.ts                   # CHANGED: every view, both themes
    ├── visual.spec.ts                 # CHANGED: new baselines; 001 home baselines removed
    └── home.spec.ts                   # CHANGED: placeholder assertions replaced
lighthouserc.json                      # CHANGED: adds /?state=empty-none
.github/workflows/ci.yml               # CHANGED: three steps added to existing jobs (no new job)
```

**Structure Decision**: Keep the single Next.js project from Feature 001. Pure logic lives in
`src/lib/inbox/` so it is unit-testable without React and so 003 can swap the data source without
touching components. Components follow the constitution's folders (`components/ui`,
`components/sections`, plus `components/illustrations` for the single Hairline wrapper).

## Complexity Tracking

No Constitution Check violations. Nothing to justify.
