# Implementation Plan: Design Refresh

**Branch**: `008-design-refresh` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/008-design-refresh/spec.md`

## Summary

Re-skin the whole app and rebuild the PR review screen so it reads comfortably: Figtree and JetBrains Mono at reading sizes, a black and white base with pastel roles, light and dark with an in-app toggle, a slim top navigation, and a files screen where comments and AI findings sit in a margin beside their lines.

The approach keeps the change small by working at the layer that already centralises appearance:

1. **Tokens first.** Every colour, size, radius and shadow already flows from `src/styles/tokens.css` into Tailwind and the shadcn primitives. Role token **names stay**; their values change (pastel fills, near-black ink on them, black primary). Most components therefore restyle without edits. Each token is written once with `light-dark()`, and a `data-theme` attribute on `<html>` selects the theme, so the toggle and the system setting share one set of values.
2. **Notes stay where they are in the DOM.** Review threads and draft comments are already rows directly under their line. At 1024px and wider (unified layout) CSS lifts each note into a right margin at the position it already occupies; a small client hook only separates overlapping notes and draws the thin lines. Below 1024px nothing is lifted, so the narrow behaviour is today's behaviour. No new DOM, no duplicated ids, no change to focus order or to test hooks.
3. **A few new pieces**: the top navigation, the theme toggle with its no-flash script, the Files disclosure that replaces the file list rail below 1360px, and the one-row AI toolbar (a regrouping of the existing controls, not new behaviour).

No database, GitHub, git or Copilot behaviour changes (spec: Safety and Permissions is N/A).

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (pinned in `.nvmrc`)

**Primary Dependencies**: Next.js (App Router, `cacheComponents`), React 19, Tailwind CSS v4, shadcn/ui on Radix, Octokit, Zod, npm. **No new runtime dependency.** Two font files are added as assets (see research R1), not packages.

**Storage**: Local PostgreSQL via Drizzle: **unchanged, no migration**. The theme choice is one value in the browser's local storage (data-model.md).

**Testing**: Vitest (unit, integration, ai), Playwright (e2e, axe, visual regression at 375/768/1280 in a pinned Podman image), Lighthouse CI, the Hallmark sloplint gate (`npm run sloplint`), `check:tokens`, `check:contrast`, `check:hairline`.

**Target Platform**: Web, mobile-first, verified at 375 / 768 / 1280px (plus the 1024 and 1360 breakpoints this feature introduces).

**Project Type**: web-application (single Next.js project; local backend via route handlers).

**Performance Goals**: LCP < 2.5s, CLS < 0.1, INP < 200ms (constitution VII). Two variable fonts replace one; fonts are preloaded with metric-matched fallbacks so the swap does not shift layout. The margin layout runs only on open files that have notes.

**Constraints**:

- Tokens and `design.md` change only through this spec (III), which is that spec.
- No behaviour test is edited to pass. Tests that assert a rule this spec **replaces** are rewritten to assert the replacement rule, are listed below, and are never loosened (spec FR-027).
- Content, wiring, routes, ids and test hooks do not change; no file is deleted except the superseded Chivo Mono font and its licence file.
- Visual baselines (172 images today) are regenerated, which needs Podman for the pinned image (`npm run test:visual:update`).

**Scale/Scope**: 80 component files under `src/components/sections` (inbox 9, pr 31, review 12, setup 28) and 11 under `src/components/ui`, 4 route areas (inbox, PR, drafts, setup with 5 sections), the root layout and stylesheet, and the test and check scripts. Most of the 80 change only through tokens and need no edit; the hand edits concentrate in `pr/`, `review/AiRunPanel`, the shell, `ui/` and the layouts.

## Constitution Check

*GATE: passed before Phase 0 and re-checked after Phase 1 design (no change).*

Source: `.specify/memory/constitution.md`.

- [x] **I. Spec first**: PASS. spec.md and this plan exist; design decisions are recorded in the tokens and `design.md`, which this feature re-locks.
- [x] **II. Single UI foundation**: PASS. Tailwind + shadcn only, no new library. New pieces (navigation, toggle, notes layout hook) are small and custom, built from the project's own `Button`, `Tabs` and tokens. The 21st MCP needs a browser sign-in that the planning session could not give, so it was not searched while planning. The first implementation task (T004) calls it for a navigation bar and a theme toggle and adapts any hit to tokens; if it still needs a sign-in, the exception is recorded in research R5 as in features 004, 006 and 007, and the user can sign in later for a re-check.
- [x] **III. Tokens**: PASS. This is the dedicated spec that amends them. One token file remains; the raw-value check is extended, not relaxed (research R3).
- [x] **IV. Hallmark gate**: PASS (planned). `npm run sloplint` (zero FAIL, every REFLEX fixed or waived with a reason) on every page and state; `/hallmark audit` on the PR files page. The design stamp in `globals.css` changes from "Wayfind" to "custom: Sky". Hallmark does not alter the tokens; the tokens are written by hand from the user's chosen mockup (research R3).
- [x] **V. Hairline**: PASS. No figure added or moved; the existing figures keep one per screen through the single wrapper, in token colours; `check:hairline` stays green.
- [x] **VI. Accessibility**: PASS (planned). WCAG 2.2 AA in both themes via the extended contrast check and axe at three widths in both themes; `:focus-visible` kept; reduced-motion fallbacks (FR-029); states keep icon, shape and word.
- [x] **VII. Responsive & performance**: PASS (planned). Verified at 375/768/1280 plus 1024 and 1360; Lighthouse CI budgets unchanged; no whole-library imports.
- [x] **VIII. Quality & testing**: PASS (planned). Unit, e2e and visual tests per user story (quickstart.md); TS strict, lint and format in CI.
- [x] **IX. Agents & tooling**: PASS. `.mcp.json` and `.vscode/mcp.json` untouched; no secrets; no MCP component was guessed (II above).
- [x] **X. Spec Kit integration**: PASS. spec.md has Experience & Feel; Safety & Permissions is N/A; this plan has the UI Plan; tasks.md will end each page with the three gate tasks.
- [x] **XI. Human in the loop**: N/A. No GitHub or git write; previews and logs are untouched.
- [x] **XII. Safe AI & git execution**: N/A. No Copilot CLI or git change.
- [x] **XIII. Local-first data & credentials**: PASS. The only new stored value is the theme, in the browser, not a credential, never sent to the server; no change to token handling, child processes or the database.
- [x] **XIV. GitHub integration contracts**: N/A. No GitHub access change.
- [x] **XV. Test data isolation**: PASS. All tests use the existing fixture stack and fixtures; no live GitHub call; no real repository data in new fixtures.

## UI Plan *(mandatory for any feature with UI)*

Source key: **project** = existing component restyled through tokens; **custom** = new, built from project primitives and tokens.

| Component / Page | Source | Tokens used | Hairline? |
|---|---|---|---|
| Root layout: fonts, theme script, `<html data-theme>` | project (edited) | `--font-body`, `--font-mono`, theme colours | no |
| `AppNav`, `NavLinks` (top navigation, not sticky) | custom (`sections/shell/`) | paper, ink, rule, `--nav-h`, `--radius-control`, `--shadow-soft`, type sm | no |
| `ThemeToggle` | custom (`sections/shell/`), on `ui/Button` | ink, paper-2, focus, `--duration-fast` | no |
| `ui/` Button, Badge, Tabs, Input, Select, Textarea, Checkbox, Switch, Dialog, Skeleton | project (class edits only where a variant hard-codes a border or weight) | role fills and ink, radii, `--shadow-soft`, weights | no |
| Inbox: `InboxScreen`, `PrRow`, `InboxToolbar`, `InboxHeader`, `StatusBadges`, `InboxState` | project | role tokens, rule, type scale | **empty states keep their single figure** |
| PR header and tabs: `PrHeader`, `PrFrame` | project (frame layout edited) | type 2xl (32px), paper, rule | no |
| Files view: `FilesView`, `FileList`, `FileSection`, `DiffTable`, `DiffRows` | project (layout edited) | `--rail-w`, diff roles, mono 16px, radii, shadow | no |
| Margin notes: `ThreadBox`, `DraftBox`, `Composer`, `FindingsList` + `MarginLayout` hook | project + custom hook (`sections/pr/MarginLayout.tsx`) | `--note-w`, `--leader-w`, source roles, rule, shadow | no |
| `ThreadPanel` (list of threads) | project (placement edited) | rule, type sm | no |
| AI toolbar: `AiRunPanel`, `RunProgress` | project (regrouped into one row) | type sm, radii, source-ai fill | no |
| Dialogs: `SubmitDialog`, `SaveAsRuleDialog`, `ShortcutHelp` | project | popover surface, `--shadow-pop` | no |
| Conversation: `Timeline*`, `Markdown`, `ConversationView` | project | prose 18px, rule | no |
| Drafts page: `ClosedDrafts`, `app/drafts/page.tsx` | project | as inbox | no |
| Setup: `app/setup/layout.tsx`, `SetupNav`, panels under `sections/setup/**` | project | rail paper-2, rule, type scale | no |
| Hairline figure wrapper | project (unchanged) | `--hairline-*` mapped to the new tokens | yes, existing only |

**Tools & MCP servers used**: Hallmark (`sloplint --render`, `/hallmark audit`, lock-the-system for `design.md`), Playwright (e2e, axe, visual), Lighthouse CI, `check:tokens`, `check:contrast`. 21st MCP: tried by task T004; see Constitution Check II.

## Project Structure

### Documentation (this feature)

```text
specs/008-design-refresh/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1 to R12
├── data-model.md        # Phase 1: the theme choice, the note view model, the role map
├── quickstart.md        # Phase 1: how to prove each user story
├── contracts/
│   ├── tokens.md        # token names kept, changed, added; type scale; light-dark format
│   ├── theme-persistence.md  # storage key, attribute, script, toggle behaviour
│   └── margin-notes.md  # DOM hooks, CSS hooks, breakpoints, numbering, labels
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

The existing single Next.js project. Paths marked **new** are created; everything else is edited in place.

```text
design.md                                   # re-locked: type, colour, surfaces, theme, margin notes
src/
├── app/
│   ├── layout.tsx                          # two fonts, theme script, <AppNav/>, suppressHydrationWarning
│   ├── globals.css                         # theme map: weights, radii, shadow-soft, base, custom variant
│   ├── drafts/page.tsx                     # restyle only
│   ├── setup/layout.tsx                    # rail surface
│   └── pr/[owner]/[repo]/[number]/page.tsx # wiring unchanged
├── styles/
│   ├── tokens.css                          # light-dark() tokens, new scale, new tokens
│   └── contrast-pairs.json                 # new pairs, black on each pastel
├── fonts/
│   ├── figtree-latin-wght-normal.woff2     # new
│   ├── jetbrains-mono-latin-wght-normal.woff2  # new
│   ├── OFL-figtree.txt, OFL-jetbrains-mono.txt # new (licences)
│   └── chivo-mono-*.woff2, OFL.txt         # removed (superseded face)
├── lib/theme/
│   └── script.ts                           # new: THEME_KEY and the inline script source (unit-testable)
└── components/
    ├── ui/                                 # restyle: button, badge, tabs, input, select, textarea, ...
    └── sections/
        ├── shell/                          # new: AppNav.tsx, NavLinks.tsx, ThemeToggle.tsx
        ├── inbox/                          # restyle; Drafts link stays in InboxHeader
        ├── pr/
        │   ├── PrFrame.tsx                 # tab-aware layout; panel becomes a disclosure on Files
        │   ├── FilesView.tsx, FileList.tsx # rail at >=1360px, Files disclosure below
        │   ├── FileSection.tsx, DiffTable.tsx, DiffRows.tsx  # card, wrap, ranges, note hooks
        │   ├── MarginLayout.tsx            # new: overlap separation and leader lines (client)
        │   └── ThreadBox.tsx, ThreadPanel.tsx, ...           # restyle
        ├── review/                         # AiRunPanel one-row toolbar; DraftBox, Composer, dialogs
        └── setup/**                        # restyle
scripts/
├── check-contrast.mjs                      # also resolves light-dark() (additive)
└── (check-tokens.mjs is unchanged: tokens.css is already excluded from it)
tests/
├── unit/                                   # theme-script, light-dark parsing, note numbering
└── e2e/                                    # theme, nav, margin-notes, type-scale specs (new);
                                            # visual baselines regenerated; one rewritten (below)
```

**Tests that change** (a replaced rule is rewritten to the new rule; a list that grows gets the longer list; never loosened):

- `tests/e2e/pr-files.spec.ts` line 95: the diff region has `overflow-x: auto` because code never wraps (feature 004). New rule: code wraps and the page does not scroll sideways; the region keeps its focusable role below 1024px.
- `tests/e2e/keyboard.spec.ts` lines 18 to 28: the Tab-order test's `STOPS` list gains the navigation's stops at its start, because this feature adds controls before the main content. Not a replaced rule; its assertions are unchanged.
- `tests/e2e/inbox.spec.ts` line 184 (at least 10 rows at 1280×800) is **not** replaced: it stays as it is and must pass with the bar and the larger text (research R13).
- Any test found during implementation that asserts the monospace-everywhere rule or the system-only theme; each is listed in tasks.md with the spec line it follows.

All other e2e, a11y, keyboard and responsive tests stay unchanged and must pass. The theme tests keep working because they emulate the system setting and no choice is stored.

**Structure Decision**: single project, edit in place. The two structural additions are one folder (`sections/shell/`) and one client hook (`MarginLayout.tsx`).

## Complexity Tracking

No constitution violation to justify. Two design choices add complexity on purpose; the simpler alternatives and why they were rejected are in research.md.

| Choice | Why needed | Simpler alternative rejected because |
|---|---|---|
| A client hook that separates overlapping margin notes and draws the thin lines (R4) | A note must stay level with its line and never overlap the next one; CSS alone cannot stack boxes that are taken out of the row flow | Leaving notes in the table rows makes the row grow and pushes the code apart, which is the layout being replaced; duplicating the DOM for the margin would duplicate ids and test hooks |
| `light-dark()` tokens plus a blocking inline script for the theme (R2) | One declaration per token, a toggle that shares the system's values, and no flash on first paint | Two copies of the dark block would drift; a cookie read in the layout would make every page dynamic and send the choice to the server; a theme library would add a dependency |

**Open decisions for the user** (the plan picks a default; each is reversible and small):

1. **Vietnamese letters.** Figtree has no Vietnamese subset: 32 of 67 Vietnamese letters (ả ạ ể ợ ự and others) are missing and fall back to the system font. The app's current face (Chivo Mono, Latin only) already behaves this way, so this is not a regression, and PR text is mostly English. Default: no extra face (spec FR-001). Option: add Be Vietnam Pro (same licence) only as a per-letter fallback. Details in research R1.
2. **Split layout.** The margin is used in the unified layout. In the split (two-column) layout, notes stay under their line as today, because two code columns plus a margin leave about 30 characters per column at 16px. The toggle keeps working. Details in research R4 and a matching amendment in spec.md.
3. **Text on pastel.** The spec says near-black text on every pastel fill, so the +/− counts and status chips are black on pastel. The mockups the user approved used deep green and red text there. Default: follow the spec. Details in research R3 and the tokens contract.

<!-- added during implementation -->
**More replaced rules found while implementing US2** (each rewritten, none loosened):
- `tests/e2e/pr-files.spec.ts` (totals test, closable sections test), `tests/e2e/pr-states.spec.ts` (300 files) and `tests/e2e/keyboard.spec.ts` (Files changed tab order) assumed the list of changed files is always on the page. From feature 008 it is a rail from 1360px and a "Files (n)" disclosure below it, so they open the disclosure first through `tests/e2e/helpers/files.ts` (`fileList`); the keyboard test waits for the first file instead, and its Tab-order assertions are unchanged.
- `tests/e2e/pr-panel.spec.ts`, `pr-review-draft.spec.ts`, `pr-review-keyboard.spec.ts`, `pr-self-review.spec.ts` and `a11y.spec.ts` assumed the thread panel is a column on the Files changed tab at 1024px and wider. From feature 008 it is the closed "Threads and comments (n)" strip there (research R6), so they open it first through `openThreadStrip` in `tests/e2e/helpers/files.ts`; every assertion after that is unchanged.
- `tests/e2e/pr-review-run.spec.ts`, `pr-review-rereview.spec.ts` and `a11y.spec.ts` (re-review case) read the stale and not-anchored markers and the draft list, which live in the thread panel; they open the strip first (`openThreadStrip`).
- `tests/e2e/setup-pages.spec.ts` and `keyboard.spec.ts` list the Tab stops of a page; the top bar adds Inbox, Setup and the theme switch in front. `tests/e2e/a11y.spec.ts` (forced colours) looks for its badge inside the pull request list, because the bar has list items too.
