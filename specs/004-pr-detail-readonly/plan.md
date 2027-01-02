# Implementation Plan: PR Detail (Read-Only)

**Branch**: `004-pr-detail-readonly` | **Date**: 2026-12-11 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-pr-detail-readonly/spec.md`

## Summary

Make "Open in app" real. Opening a PR from the inbox shows it the way GitHub does, in two views,
**Conversation** and **Files changed**, with review threads inline under their lines and a side
panel to jump between threads and general comments. The inbox gains a **new** badge (comments,
reviews, commits since I last opened a PR). Everything is read-only toward GitHub; the only writes
are local marks (viewed, done), the open baseline, a stored copy for offline reading and the diff
layout choice.

Eight decisions shape the design (details in [research.md](./research.md)):

1. **The badge is timestamps from the fetch plus one baseline time per PR.** Each inbox fetch
   stores, per PR, the times of comments, reviews and commits not made by me; the badge counts
   those later than the PR's `opened_at`. It works offline and ignores my own activity (R1).
2. **Opening is a user action recorded by a server action**, never a side effect of a render or a
   prefetch, and the baseline is the time the data on screen was loaded (R2).
3. **Load live on open, stream the body behind a header drawn from stored data.** The title is in
   the first HTML so the performance budget does not depend on GitHub's speed; a stored copy backs
   the read when GitHub cannot be reached (R3).
4. **One GraphQL document plus REST for files.** `PrDetail` returns header, timeline and threads;
   `GET …/pulls/{n}/files` gives patches and blob shas. Probed read-only on a public PR before
   planning (R4, Probes 1 to 3).
5. **Our own small diff parser and native `<details>` per file.** Threads anchor by path, side
   and line; outdated threads keep their code; large files start closed (R5).
6. **Markdown is rendered on the server into React elements, never as HTML.** `react-markdown` and
   `remark-gfm`, raw HTML dropped, images shown as links, URLs filtered (R6).
7. **Marks follow content**: a viewed mark is tied to the file's blob sha and clears when the file
   changes; a done mark is tied to the item (R7). All PR-related data is deleted when the PR is
   merged, closed or leaves my lists (R9).
8. **One route, one client frame.** Both views and the panel come in one payload; `PrFrame` keeps
   both mounted, owns the tab, filter and jump behaviour (R8). The inbox query moves into the
   address so "back to inbox" keeps tab, filters and sort.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (`.nvmrc`)

**Primary Dependencies**: Next.js 16.5 (App Router, server components, server actions, `PageProps`),
React 19, Tailwind v4, shadcn/ui, `@octokit/core`, Zod 4, Drizzle ORM + `postgres`. New:
`react-markdown` ^10 and `remark-gfm` ^4 (server-side content parsing; not UI or styling libraries,
see Constitution Check II). shadcn component added: `checkbox`; `tabs`, `button`, `badge`,
`skeleton`, `label` already exist. No diff or virtual-scroll library.
Added 2027-01-02 (FR-031, research R15): `lowlight` ^3 and `highlight.js` ^11 (server-side tokenizing
only; no styles or components).

**Storage**: Local PostgreSQL via Drizzle. One versioned migration `0002_pr_detail` adds four
tables and two columns ([data-model.md](./data-model.md)). No credential is stored.

**Testing**: Vitest `unit` (parser, anchoring, panel, new-item rule, Markdown safety, address,
query string), contract tests on hand-written recorded-format fixtures
([contracts/github-operations.md](./contracts/github-operations.md)), Vitest `integration` on real
PostgreSQL (loader, actions, lifecycle, migration), Playwright e2e on the fixture stack with axe in
both themes, visual baselines, Lighthouse CI, Hallmark sloplint
([contracts/ci-checks.md](./contracts/ci-checks.md)).

**Target Platform**: Web (mobile-first; 375 / 768 / 1280 px); the app still runs locally on Windows,
nothing here is platform specific.

**Project Type**: web-application (single Next.js project, as in 001 to 003).

**Performance Goals**: LCP < 2.5 s, CLS < 0.1, INP < 200 ms (TBT < 200 ms in Lighthouse CI) on the
PR page. A typical PR's Conversation readable in under 3 s and a 300-file PR's file list in under
5 s (spec SC-001); the inbox still opens from stored data in under 1 s (003 SC-001) although each
row now computes a badge from stored data.

**Constraints**: Read-only toward GitHub (SC-005): `query` documents and `GET` only. Token never in
the browser, database, logs, cache payload or error text (SC-006). No raw HTML from GitHub text
ever reaches the DOM. Server-only Markdown and Octokit code never reach a client bundle
(`check:bundle`). No real GitHub in tests.

**Scale/Scope**: One user; up to ~1,000 PRs in the lists; a PR with up to 1,000 timeline items,
500 threads and 3,000 files (beyond which the view says it is partial). 1 route, 1 server-action
module, 1 migration, ~25 components, 4 new GitHub-module exports (one operation plus types).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Source: `.specify/memory/constitution.md` (v1.2.0).

- [x] **I. Spec first**: PASS. `spec.md` (clarified, eight decisions) and this plan exist before
  code. Planning and the analysis pass changed the spec in these places, each written back into
  `spec.md` first: US5-6 (GitHub does not say whether a PR is deleted or unreadable, so the message
  says "cannot be found or read"), FR-002 (marks are not offered on a PR that is not stored),
  US2-7 and FR-012 (GitHub does not tell a binary file from an empty one, so one sentence names
  both), US4-5 and FR-019 (the 30-minute visit rule for the **New** markers), US5-2 and FR-018
  (reading a stored copy does not count as opening), SC-001 (hand-measured on a real network) and
  a new FR-030 (the cleanup rule, split out of FR-021). `docs/product.md` gets a
  new decision **D18** in the same PR (PR detail loads live; stored only while open and in my
  lists; a merged or closed PR is not shown; "new" means since I last opened it; panel default per
  list); its section 6.1 "new" sentence is left as is.
- [x] **II. Single UI foundation**: PASS. Tailwind + shadcn only; new shadcn `checkbox`; everything
  else reuses `components/ui`. `react-markdown` and `remark-gfm` turn text into React elements on
  the server; they ship no styles or components and are not a UI library in the sense of the rule
  (the named examples are MUI, Chakra, Bootstrap, Astryx, StyleX, CSS-in-JS). This reading was
  **confirmed by the developer on 2026-12-11** (spec Clarifications) and is recorded in
  Complexity Tracking so the reasoning is reviewable. Sourcing order for each new component is in the
  UI Plan. 21st MCP needs browser OAuth that this session cannot do, so it is skipped and recorded,
  as in 002 and 003.
- [x] **III. Tokens**: PASS. No token or `design.md` change (spec FR-026, SC-010). Diff rows use
  `--color-diff-*`; **New** uses `--color-label-new*`; local marks use `--color-source-mine*`;
  GitHub content uses `--color-source-github*`; thread-state labels reuse `--color-label-changed*`
  (Unresolved), `--color-ci-none*` (Resolved) and `--color-ci-pending*` (Outdated), always with
  words and icons, never color alone. `design.md` defines those roles for other meanings, so each
  reuse is recorded in a component comment and confirmed by `/hallmark audit`; if the audit finds
  the meaning too far, a dedicated design spec is opened rather than changing tokens here.
  `check:tokens` stays in CI over the new files.
- [x] **IV. Hallmark gate**: PASS (planned). `scripts/pr-pages.mjs` adds every PR view to the gate;
  zero FAIL; REFLEX fixed or waived with a reason; `/hallmark audit` on the PR page.
- [x] **V. Hairline**: PASS. No figure on any PR page or state (`check:hairline` expects none).
- [x] **VI. Accessibility**: PASS (planned). WCAG 2.2 AA; tabs, disclosure, checkbox and toggle
  semantics; focus moved on jump; status changes in `role="status"`; visible `:focus-visible`;
  reduced-motion instant jump; meaning never by color alone; axe on every view in both themes.
- [x] **VII. Responsive & performance**: PASS (planned). Mobile-first; 375/768/1280 baselines;
  split layout falls back to unified below 768 px; only code areas scroll horizontally; header
  streamed ahead of the live body; Lighthouse covers F1, F2 and F6; no whole-library imports; server
  rendering keeps Markdown out of the client.
- [x] **VIII. Quality & testing**: PASS (planned). Every user story maps to tests in the
  traceability table in [quickstart.md](./quickstart.md); pure logic has unit tests; database
  behaviour has integration tests; contract tests cover every GitHub shape used.
- [x] **IX. Agents & tooling**: PASS. No secret is committed; `.mcp.json` and `.vscode/mcp.json`
  untouched. Next.js APIs (`PageProps`, `connection()`, server actions, `instant`) are read from
  `node_modules/next/dist/docs`, the `react-markdown` options from the installed package, and the
  shadcn `checkbox` props from the generated file, not guessed.
- [x] **X. Spec Kit integration**: PASS. Spec has "Experience & Feel" and "Safety & Permissions";
  this plan has "UI Plan"; `tasks.md` will end the PR page with sloplint, accessibility and visual
  tasks.
- [x] **XI. Human in the loop**: PASS. No write to GitHub or git exists. Local writes (viewed,
  done, open baseline, stored copy, diff layout) are either caused by an explicit click
  (viewed, done, layout), by the user having opened and seen the PR (baseline), or are data
  hygiene (stored copy and cleanup). The marks say "(local)" in their names. Nothing is applied,
  posted or resolved; suggestion blocks have no apply control.
- [x] **XII. Safe AI & git execution**: PASS (N/A for execution). No Copilot CLI run, no git
  command, no worktree. PR text, paths and logins are untrusted: rendered as text or safe
  Markdown only, never interpolated into a command, URL filter on links, images never loaded.
- [x] **XIII. Local-first data & credentials**: PASS. Token read server-side only through the
  existing client; scopes unchanged (`repo` for reading PRs, `read:org` as before); the cache
  payload is validated to hold no token or non-`github.com` URL; new tables only through a
  versioned migration with the documented schema in `data-model.md`; loopback rules unchanged.
- [x] **XIV. GitHub integration contracts**: PASS. All access goes through `src/server/github/`
  (one new operation, Zod-validated, read-only documents); contract tests replay fixtures; e2e talks
  to the local fixture server only and asserts its log has no write. Rate limits are reported with
  a retry time, never looped; staleness is handled by the load time, Refresh and the stored-copy
  notice. Line-comment submission rules are N/A (no review is posted).

**Post-design re-check (after Phase 1)**: all items unchanged; no violation. Follow-ups the design
makes visible, none a violation:

- II: the two Markdown dependencies are the first content-parsing libraries; if the rule is ever
  read more strictly, the fallback is a sanitiser-free subset renderer (rejected now, R6).
- III: label-role reuse waits for `/hallmark audit` (tasks will include it).
- R14 items (replies as reviews, unlinked commit authors, dismissed reviews) rest on GitHub
  behaviour that only a real token can confirm; each degrades to a documented, safe answer.

## UI Plan

| Component / Page | Source | Tokens used | Hairline? |
|------------------|--------|-------------|-----------|
| `PrPage` (`/pr/[owner]/[repo]/[number]`, server) | project | layout and type tokens | no |
| `PrHeader` (server: title, branches, labels, `CiBadge`, `ReviewBadge`, links) | project (`StatusBadges`, `Button`, `Badge`) | `--color-ink`, `--color-muted`, `--color-rule`, existing badge roles | no |
| `PrFrame` (client: tabs, tab in address, scroll restore, panel filter, jump) | project `Tabs` | `--color-rule`, `--color-focus` | no |
| `LoadedLine` + `RefreshDetail` (client) | project `Button` | `--color-muted`, motion tokens | no |
| `PrNotice` (stored copy, partial) | custom, reuses 003 `FetchNotice` styling | `--color-ci-pending*`, `--color-ci-failing*` as text + icon | no |
| `Markdown` (server) + `SuggestionBlock` | custom, `react-markdown` | `--color-ink`, `--color-rule`, `--color-diff-*` | no |
| `Timeline`, `TimelineComment`, `TimelineReview`, `TimelineCommit` | custom | `--color-source-github*`, `--color-rule`, `--color-review-*` (verdict word + icon) | no |
| `NewMarker` | custom | `--color-label-new*` | no |
| `FilesView`, `FileList`, `FileSection` (`<details>`) | custom | `--color-paper-2`, `--color-rule` | no |
| `DiffTable` (unified, split) | custom | `--color-diff-add*`, `--color-diff-remove*`, `--color-diff-context*`, `--color-diff-highlight*`, mono font token | no |
| Syntax colours in `DiffTable` / `DiffRows` (FR-031) | `lib/pr/highlight.ts` (server, `lowlight`) | `--color-syntax-*` | no |
| `ThreadBox`, `ThreadComment`, `ThreadState` | custom | `--color-source-github*`, `--color-label-changed*`, `--color-ci-none*`, `--color-ci-pending*` | no |
| `ThreadPanel` (client) | custom, composes `Button`, `Badge` | `--color-paper-2`, `--color-rule`, `--color-focus` | no |
| `ViewedToggle`, `DoneToggle` (client, optimistic) | project/shadcn `checkbox` (added), `Button` | `--color-source-mine*` | no |
| `LayoutToggle` (client) | project `Button` pair, `aria-pressed` | `--color-accent`, `--color-rule` | no |
| `OpenTracker` (client, no markup; calls `recordOpen`) | custom | none | no |
| `PrState` (not tracked, not found, error, invalid) | project state components pattern | existing | no |
| `PrBodySkeleton` | project `Skeleton` | `--color-paper-3` | no |
| `PrRow` (CHANGED: link "Open in app", `NewBadge`) | project | `--color-label-new*` | no |
| `InboxScreen` (CHANGED: query from and to the address) | project | unchanged | the 4 empty states keep one figure |

**Tools & MCP servers used**: Hallmark (sloplint gate, `/hallmark audit`), shadcn CLI (`checkbox`),
Playwright (e2e, axe, visual), Lighthouse CI, Drizzle Kit (migration). 21st MCP: not used (needs
browser sign-in not available in this session).

## Project Structure

### Documentation (this feature)

```text
specs/004-pr-detail-readonly/
├── plan.md                         # This file
├── research.md                     # Phase 0 (R1 to R14, three read-only probes)
├── data-model.md                   # Phase 1
├── quickstart.md                   # Phase 1
├── contracts/
│   ├── github-operations.md        # fetchPrDetail, GraphQL and REST, mapping, InboxSearch change, contract tests
│   ├── pr-detail-data-and-states.md# Route, loader, results, server actions, inbox and fetch-run changes
│   ├── pr-detail-ui.md             # Frame, views, panel, marks, states, text safety, accessibility
│   └── ci-checks.md                # Fixture PRs, fixture server changes, tests, gates, dependencies
├── checklists/requirements.md
└── tasks.md                        # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── page.tsx                           # CHANGED: parses the inbox query from the address
│   └── pr/
│       ├── actions.ts                     # NEW: recordOpen, setViewed, setDone, setDiffLayout
│       └── [owner]/[repo]/[number]/page.tsx   # NEW: server component, header first, body in Suspense
├── components/
│   ├── ui/checkbox.tsx                    # NEW (shadcn)
│   └── sections/
│       ├── inbox/                         # CHANGED: PrRow (link, NewBadge), InboxScreen (initial query, replaceState), StatusBadges
│       └── pr/                            # NEW: PrHeader, PrFrame, LoadedLine, RefreshDetail, PrNotice, Markdown, SuggestionBlock,
│                                          #      Timeline*, NewMarker, FilesView, FileList, FileSection, DiffTable, ThreadBox,
│                                          #      ThreadComment, ThreadState, ThreadPanel, ViewedToggle, DoneToggle, LayoutToggle,
│                                          #      OpenTracker, PrState, PrBodySkeleton
├── lib/
│   ├── inbox/                             # CHANGED: schema.ts (newActivity), rows.ts, messages.ts (+pr_not_found), sample-data.ts;
│   │                                      #          NEW query-string.ts
│   └── pr/                                # NEW: schema.ts (Zod view models and the PrPageResult union), patch.ts, threads.ts,
│                                          #      panel.ts, new-items.ts, address.ts, text.ts
└── server/
    ├── db/schema.ts                       # CHANGED: four tables, activity and diff_layout columns
    ├── github/                            # CHANGED: operations/pr-detail.ts (NEW), map.ts (+activity, detail mappers),
    │                                      #          schemas.ts, errors.ts (+pr_not_found), operations/pull-requests.ts (InboxSearch), index.ts
    ├── inbox/                             # CHANGED: store.ts (activity, cleanup), fetch-run.ts (complete flag), view.ts (newActivity)
    ├── pr/                                # NEW: load.ts, cache.ts, marks.ts, open-state.ts
    └── settings/store.ts                  # CHANGED: diff layout read/write

src/app/pr/diff/route.ts                   # ONLY IF the 300-file budget fails (research R13): lazy diffs of closed files

drizzle/0002_pr_detail.sql                 # NEW: generated by drizzle-kit
package.json, package-lock.json            # CHANGED: react-markdown, remark-gfm
lighthouserc.json                          # CHANGED: F1, F2, F6
scripts/
├── pr-pages.mjs                           # NEW: PR_PAGES for the Hallmark gate
├── sloplint-gate.mjs                      # CHANGED: renders PR_PAGES
├── check-bundle.mjs                       # CHANGED: Markdown packages forbidden in client files
└── db-check.ts                            # CHANGED: new tables and columns
docs/product.md                            # CHANGED: decision D18
tests/
├── unit/ contract/ integration/           # NEW and CHANGED as listed in contracts/ci-checks.md
├── fixtures/github/                       # NEW: PrDetail, PrTimeline, files and later-variant fixtures; search fixtures extended
├── support/                               # CHANGED: fixtures.ts (variant), github-fixture-server.ts (variant control), seed-from-sample.ts
└── e2e/                                   # NEW and CHANGED as listed in contracts/ci-checks.md (helpers/stack.ts, helpers/views.ts)
```

**Structure Decision**: Keep the single Next.js project and the boundaries from 003. Server-only code
is under `src/server/`; `src/app/pr/actions.ts` and the page may import it (ESLint allows
`page.tsx`, `layout.tsx`, `actions.ts`, `route.ts` under `src/app`) and no component under
`src/components/**` may. Pure logic that both server and tests need (parser, anchoring, panel,
new-item rule, address and query-string parsing, view-model schemas) sits in `src/lib/` so it is
unit-testable without a database or React. The Markdown component and the diff table have no
`"use client"` and import nothing from `src/server`; they run on the server only, so the client
bundle holds just the frame, panel and toggles.

## Complexity Tracking

| Item | Why needed | Simpler alternative rejected because |
|------|------------|--------------------------------------|
| Two content-parsing dependencies (`react-markdown`, `remark-gfm`), a reading of constitution II | GitHub text is Markdown with tables and task lists; the spec requires formatted text that can never execute (FR-007, FR-024) | Injecting GitHub's `bodyHTML` needs a sanitiser (a second dependency and the main attack surface); a hand-written subset renderer is where tables and nested lists break and bypass. Neither is a UI or styling library as the rule names them. |

| `lowlight` + `highlight.js`, and five new `--color-syntax-*` tokens (FR-031) | Colouring code needs a grammar per language, Groovy included | A hand-written tokenizer is wrong on most languages; Shiki is closer to GitHub but async and much heavier; highlight.js themes would hardcode colours (III). The tokens are a design decision, recorded in `design.md` and `contrast-pairs.json`. |

No Constitution Check item is a violation.
