# Implementation Plan: AI Review → Line Comments

**Branch**: `007-ai-review-line-comments` | **Date**: 2026-12-14 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/007-ai-review-line-comments/spec.md`

## Summary

Add the review half of the product to the PR detail view of feature 004. A run panel starts a Copilot CLI
review in the PR's detached worktree (005), batched by file; the findings become a **local draft review**
stored in PostgreSQL and shown as comment boxes under their lines in Files changed. I edit, delete (with a
reason) or add comments, import any pending GitHub review, and **Submit** the whole draft as **one**
GitHub review after a preview, a fresh anchoring check and an explicit confirm. The same engine gives
"only changes since my last review", staleness marks, Self-review (never posted), Save as rule (reusing
006's form) and keyboard shortcuts.

Approach, from [research.md](./research.md): the review is a background job polled by the browser (R2);
the prompt carries a diff with numbered lines (R3); bad findings are dropped one by one (R4, amends the 005
record); submit validates against the diff GitHub shows and sends one REST request, with a reconcile step
for an unknown outcome (R5, R7, R8); the diff rows become a client component fed server-rendered thread
boxes, so edits are instant and Markdown stays on the server (R9); drafts live in their own tables with a
lifecycle that keeps unsent comments for 30 days after a PR closes (R11). No dependency is added.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (pinned in `.nvmrc`)

**Primary Dependencies**: Next.js 16 (App Router, server actions and route handlers as the local backend),
Tailwind CSS v4, shadcn/ui (adds `dialog`), `@octokit/core` behind the single GitHub module, Zod, Drizzle,
npm. **No new package.**

**Storage**: Local PostgreSQL (`compose.yaml`, Podman) via Drizzle; migration `0004_review_drafts.sql`:
`review_drafts`, `draft_comments`, `review_runs`, `finding_outcomes`, `activity_entries`
([data-model.md](./data-model.md)). Nothing in them is ever sent to GitHub except what the user submits.

**Testing**: Vitest (unit, integration with a test database, `ai` project with the fake Copilot),
contract tests on recorded fixtures, Playwright (e2e on the fixture stack with a fixture GitHub server and
a fake Copilot, axe, visual at 375/768/1280, INP), Lighthouse CI, Hallmark sloplint.

**Target Platform**: Web, mobile-first; the app and its server run on the user's Windows machine.

**Project Type**: web-application (single Next.js app, as 003 to 006).

**Performance Goals**: LCP < 2.5 s, CLS < 0.1, INP < 200 ms on the PR page, including a file of 1,500
rendered diff lines with a draft (constitution VII). Review: first findings within 2 minutes of pressing
the button for a small PR with a cloned repository (spec SC-001).

**Constraints**: One run per PR; Copilot confined to the PR worktree, read-only tools, 10 min per batch;
no write to GitHub before the Submit confirm; the Markdown renderer and the AI modules never reach the
client bundle (`check:bundle`); prompts travel in a file; a worktree path longer than about 200 characters
is refused (005).

**Scale/Scope**: One user, one machine. Up to 3,000 files and 500 AI findings per run (existing caps), 40
batches per run, a few hundred comments in a draft.

## Constitution Check

*GATE: passed before Phase 0, re-checked after Phase 1 design (no change).*

- [x] **I. Spec first**: `spec.md` (with clarifications of 2026-12-14) and this plan exist. The decisions
  that change earlier records are written down: the GitHub module's read-only contract and the 005
  decision record are amended in this feature (see Complexity Tracking); `docs/product.md` is updated in
  the same PR (spec FR-041).
- [x] **II. Single UI foundation**: Tailwind + shadcn/ui only. Sourcing order followed for each component
  in the UI Plan: existing project components first; the 21st MCP is **not used** (it needs browser OAuth,
  which this session cannot do; skipped and recorded in research R21, as in features 004 and 006); then
  custom with project tokens; `dialog` comes from the shadcn CLI.
- [x] **III. Tokens**: only token classes (`bg-paper`, `text-ink`, `text-muted`, `bw-hair`, `border-rule`,
  `bg-source-ai-bg`/`text-source-ai`, `source-mine`, `source-github`, `bg-diff-*`, `text-destructive`,
  `--color-focus`). The three **source** token pairs that distinguish AI / mine / GitHub already exist in
  `tokens.css`. `tokens.css` and `design.md` are not changed; `check:tokens` runs in CI.
- [x] **IV. Hallmark gate**: sloplint `--render` planned for the PR page (with a draft and with the
  dialogs open, via `scripts/pr-pages.mjs`) and the new `/drafts` page; zero FAIL; REFLEX fixed or
  waived with a reason recorded in `tasks.md`. No gradient, nested-card or emoji pattern is used: a comment
  box is a bordered row under its line, not a card inside a card.
- [x] **V. Hairline**: **not used.** No hero, empty, onboarding or error screen is added; the empty state
  of `/drafts` is a sentence.
- [x] **VI. Accessibility**: WCAG 2.2 AA; every action is a real control with an accessible name; the **+**
  per line is a `<button>`; severity is text, not colour alone; focus is moved on open/close of dialogs
  and into comment boxes with `:focus-visible` rings; shortcuts never fire in fields and `?` lists them;
  `prefers-reduced-motion` fallback for the progress bar and scroll-into-view (`behavior: "auto"`).
  axe checks on the PR page with a draft, both dialogs and `/drafts`.
- [x] **VII. Responsive & performance**: verified at 375/768/1280. Comment boxes wrap under the line on a
  phone and the split layout falls back to unified below 768 px as 004 does. INP guarded by the closed-file
  rules, per-file draft context and the new 1,500-line e2e case. No whole-library import.
- [x] **VIII. Quality & testing**: strict TS; lint and format in CI; unit, integration, AI, contract and e2e
  tests per user story are listed in [contracts/review-run.md](./contracts/review-run.md),
  [contracts/github-review-operations.md](./contracts/github-review-operations.md) and
  [quickstart.md](./quickstart.md); visual regression for the new states at the three breakpoints.
- [x] **IX. Agents & tooling**: `.mcp.json` and `.vscode/mcp.json` untouched; no secrets (the token stays
  in the GitHub module; fixtures hold none, and the token-leak test covers the new tables); component APIs
  are read from the code and the shadcn registry, not guessed.
- [x] **X. Spec Kit integration**: spec has Experience & Feel and Safety & Permissions; this plan has the UI
  Plan; `tasks.md` will end the PR page and `/drafts` with the sloplint, accessibility and visual tasks.
- [x] **XI. Human in the loop**: the only GitHub writes are Submit (`POST …/reviews`) and, inside the same
  confirmed submit, deleting my own pending review. Each is behind the confirm step that lists the exact
  text, positions, verdict and summary. AI output is only ever a draft comment or a summary proposal. Every
  write is logged (`activity_entries`: what, where, when, source run and model). Worktree preparation
  writes only inside the clone's `.git` area and is logged too.
- [x] **XII. Safe AI & git execution**: reuses 005 unchanged for execution: argument arrays, one resolved
  Copilot path and version recorded on the run row, read-only tools (`view`, `grep`, `glob`), no shell or
  URL, detached worktree from the repos folder, never my checkout, no trust or allow-all flags, the
  worktree's Copilot configuration never trusted, 10-minute limit per batch, environment scrubbed. PR text,
  rule text, my instruction and the model's own output are untrusted data (prompt in a file inside a data
  block; output schema-validated, paths checked against the diff). **No push and no project command**: this
  feature never pushes.
- [x] **XIII. Local-first**: token only in the GitHub module on the server; git and Copilot use their own
  sign-ins; new tables are local, documented in `data-model.md`, created by a versioned Drizzle migration;
  `DATABASE_URL` and `.env.example` unchanged; child environments are scrubbed by 005's `exec`. No new
  scope: `repo` covers creating a review and deleting my pending review.
- [x] **XIV. GitHub integration contracts**: every new call is in the one module with Zod-parsed
  responses; contract tests on hand-written fixtures; e2e uses the fixture server, never GitHub; line
  comments are one review in one request, each position validated with `isAnchored` against the diff
  fetched seconds before; rate limit, stale head (`head_moved`) and unknown outcome are handled explicitly.
- [x] **XV. Test data isolation**: automated tests use fixtures, the fixture server and local bare
  repositories only. The live proof (quickstart C) uses only `luongnguyentrinh-kms/TestPR`, on the user's
  explicit action; the agent pushes, comments or reviews nowhere else. Fixtures hold invented names.

## UI Plan

| Component / Page | Source | Tokens used | Hairline? |
|------------------|--------|-------------|-----------|
| `AiRunPanel` (model, rule sets, instruction, files, range, button, progress, cancel, notices) | custom on project `Select`, `Checkbox`, `Textarea`, `Button`, `Badge`, `Label` (21st skipped, R21) | `bg-paper-2`, `text-ink`, `text-muted`, `bw-hair`, `border-rule`, `--space-*`, `--radius-control` | no |
| `RunProgress` (stage, batch n of m, Cancel) | custom | `text-muted`, `bg-accent`, `--duration-fast` (reduced-motion safe) | no |
| `DraftProvider` / `useDraft` (context, optimistic updates, version conflicts) | custom (no UI) | n/a | no |
| `DiffRows` (client: unified and split rows, **+** buttons, draft boxes, composer) | adapted from the existing `DiffTable` rows | `bg-diff-*`, `text-diff-*`, `text-muted` | no |
| `DraftBox` (a comment under its line: source label, severity, rule, explanation, text, suggestion, Edit, Delete, Save as rule) | custom, reuses `SuggestionBlock` | `bg-source-ai-bg`/`text-source-ai`, `source-mine`, `source-github`, `border-rule`, `text-destructive` | no |
| `DeleteReasons` (four one-click reasons + skip) | custom on `Button` | `bg-paper-2`, `border-rule` | no |
| `Composer` (add own comment, range, suggestion toggle) | custom on `Textarea`, `Button` | as above | no |
| `FindingsPanel` (side list, next/previous, deleted list, dropped list, stale/not-anchored marks) | extends `ThreadPanel` (new tab inside the same panel) | `bg-paper`, `text-ink`, `text-muted` | no |
| `SubmitDialog` (comments, verdict, summary, draft a summary, pending-review notice, blocked list) | shadcn `dialog` + project controls | `bg-paper`, `shadow-pop`, `border-rule` | no |
| `SaveAsRuleDialog` (reuses 006 `RuleForm`) | shadcn `dialog` + existing `RuleForm` | as 006 | no |
| `AiCommentNav` (previous / next AI comment in the sticky tab row, added 2027-01-03, FR-037) | custom on `Button` | `pastel-sky`, `text-ink` | no |
| `ShortcutHelp` (`?` list) | shadcn `dialog` | `font-mono` for keys | no |
| `ClosedDrafts` page `/drafts` (list, read-only comments, Discard) | custom on project controls | `bg-paper`, `text-ink`, `bw-hair` | no |
| Inbox link "Drafts of closed PRs (n)" | custom link in `InboxHeader` | `text-accent` | no |

**Tools & MCP servers used**: 21st MCP: not used (needs browser sign-in this session cannot do; recorded in
research R21), shadcn CLI (`dialog`), Hallmark sloplint, Playwright with axe, Lighthouse CI,
Drizzle Kit.

## Project Structure

### Documentation (this feature)

```text
specs/007-ai-review-line-comments/
├── plan.md                      # this file
├── research.md                  # R1 to R21
├── data-model.md                # tables, states, view models
├── quickstart.md                # offline, e2e, live proof, gates
├── contracts/
│   ├── github-review-operations.md
│   ├── review-actions.md
│   └── review-run.md
├── checklists/requirements.md
└── tasks.md                     # /speckit-tasks
```

### Source Code (repository root)

```text
drizzle/0004_review_drafts.sql  (+ meta snapshot and journal entry)
src/server/db/schema.ts                      # + 5 tables

src/lib/ai/anchor.ts                         # + anchorsFromFiles, partitionReviewAnchors (replaces checkReviewAnchors)
src/lib/ai/output-schema.ts                  # ReviewAnswer type (structure checks unchanged)
src/lib/ai/review-prompt.ts                  # NEW pure prompt builder
src/lib/review/                              # NEW pure: batches, schema, actions, keymap, summary, similar,
                                             #   limits, dedupe, since-range, staleness, rule-mapping, run-status,
                                             #   submit-preview, prefill-rule
src/lib/rules/match.ts                       # NEW pure file-scope matcher (006 left it to 007)
src/lib/inbox/messages.ts                    # + codes review_rejected, access_denied, outcome_unknown, run texts

src/server/github/operations/review.ts       # NEW reads (target, threads, context, pending, states) + createReview + deletePendingReview
src/server/github/operations/files.ts        # NEW fetchPrFiles (extracted from pr-detail.ts)
src/server/github/{index.ts,errors.ts,README.md}   # exports, write classifier, doc
src/server/ai/answer.ts, copilot-run.ts      # amended: partition, ReviewAnswer
src/server/review/                           # NEW: run.ts, active-runs.ts, store.ts (drafts, comments),
                                             #   pending-sync.ts, submit.ts, reconcile.ts, lifecycle.ts,
                                             #   outcomes.ts, preflight.ts, activity.ts, status.ts
src/server/pr/load.ts                        # ended branch calls closeDraft
src/instrumentation.ts                       # purgeClosedDrafts at start-up
src/server/inbox/fetch-run.ts                # calls reconcileDrafts and purgeClosedDrafts

src/app/pr/review-actions.ts                 # NEW server actions
src/app/api/review/runs/[id]/route.ts        # NEW GET status
src/app/pr/[owner]/[repo]/[number]/page.tsx # loads draft + panel data, mounts DraftProvider
src/app/drafts/page.tsx                      # NEW closed drafts

src/components/ui/dialog.tsx                 # shadcn
src/components/sections/pr/                  # DiffTable (server parse) -> DiffRows (client), FileSection,
                                             #   FilesView, PrFrame (panel tabs), ThreadPanel
src/components/sections/review/              # NEW: AiRunPanel, RunProgress, DraftProvider, DraftBox,
                                             #   DeleteReasons, Composer, FindingsPanel, SubmitDialog,
                                             #   SaveAsRuleDialog, ShortcutHelp, ClosedDrafts, useReviewShortcuts
src/components/sections/inbox/InboxHeader.tsx# + link to /drafts

tests/unit/review/*.test.ts  tests/unit/rules/match.test.ts  tests/unit/github/exports.test.ts (updated)
tests/ai/review-run.test.ts  (+ answer/output-schema/hostile-input updated)
tests/contract/github/review-*.test.ts  tests/fixtures/github/*review*, *compare*, *reviewtarget*
tests/integration/review-store.test.ts review-lifecycle.test.ts review-migration.test.ts
tests/e2e/pr-review-*.spec.ts pr-self-review.spec.ts pr-save-as-rule.spec.ts drafts-closed.spec.ts
tests/support/github-fixture-server.ts (two write routes), fake-copilot.mjs (review answers), fixtures
docs/product.md (D20 and 6.3/6.4 wording)   specs/005-copilot-cli-spike/decision-record.md (amendment)
```

**Structure Decision**: the existing single Next.js app. Pure logic in `src/lib/` (unit-testable without a
database or process), database and process code in `src/server/`, the one GitHub module extended in
place, server actions beside the PR page as 004 did, components under `src/components/sections/review/`
with the diff rows staying where they are.

## Complexity Tracking

No Constitution Check item fails. Three deliberate changes to earlier records are listed so review can
check them:

| Change | Why needed | Simpler alternative rejected because |
|--------|------------|--------------------------------------|
| The GitHub module stops being read-only (two write routes) | The feature exists to post a review; the module README says a later spec adds operations "through its own spec", and this is it | Calling GitHub from elsewhere breaks XIV |
| The 005 decision record's "reject the whole answer on the first bad item" is relaxed for findings outside the diff | Clarification of 2026-12-14: one bad finding must not cost the review | Keeping it makes a single mis-numbered line discard a whole run |
| `DiffTable` rows move to a client component | Instant edit, add, delete, restore and keyboard movement without re-fetching the PR (R9) | A server refresh per edit re-reads GitHub (slow) and a slot-row portal doubles the DOM |
