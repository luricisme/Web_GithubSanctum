# Implementation Plan: Resolve Comments Flow

**Branch**: `009-resolve-comments-flow` | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/009-resolve-comments-flow/spec.md`

## Summary

On a PR I authored (head branch in the same repository), I select review threads, general comments or
self-review findings and press **Resolve with AI** (or **Fix with AI** on findings). A read-only Copilot run in
the PR's worktree returns, per target, exact-text edits and a drafted reply, or a "no change needed" reply.
The app turns each proposal's edits into a git diff of its own, shows it inside the thread's box, and I approve,
reject, edit or regenerate. Approved proposals are applied to the worktree in the apply step; I may run the
repository's quick check; **Commit and push** shows message, branch, files and combined diff, then makes one
commit and a normal push to the PR's head branch. Afterwards each handled target gets a drafted reply with the
commit link and an "also resolve" choice; one confirm posts them (thread replies, resolves, a quoting PR
comment for general comments). Every write is logged locally.

One line per layer:

- **Pure, shared** (`src/lib/resolve/`): answer schema, prompt, edits-to-text helpers, command parser, commit
  message and reply drafting, proposal state machine, view types and action inputs. No I/O.
- **Server** (`src/server/resolve/`): run job, diff building, apply and back, commit and push, reply ledger and
  send, quick check, VS Code launcher, store, status. Calls `src/server/ai` (worktree, run, push) and the GitHub
  module only through their exports.
- **GitHub module** (`src/server/github/operations/thread-writes.ts`): three mutations, Zod both ways.
- **AI contract** (`src/lib/ai`, `src/server/ai`): the `fix` run kind becomes read-only with a new answer schema
  (amends feature 005, see [contracts/fix-answer.md](contracts/fix-answer.md)).
- **UI**: `ResolveProvider`, checkboxes on targets, `ProposalBox` in thread and finding boxes, `ResolveDock`
  (apply, quick check, commit, replies), Resolve button in the run panel, two Setup fields.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (pinned in `.nvmrc`)

**Primary Dependencies**: Next.js (App Router, server actions and route handlers as the local backend), Tailwind CSS v4, shadcn/ui (existing `Button`, `Dialog`, `Checkbox`, `Textarea`, `Switch`, `Badge`, `Input`), Octokit (via the existing client), Zod, npm. No new dependency: git and Copilot are started with the existing `spawnSafe`/`git()` helpers, hashes use `node:crypto`.

**Storage**: Local PostgreSQL via Drizzle; one migration `0006_resolve_flow.sql` (tables `resolve_runs`, `resolve_proposals`, `resolve_pushes`, `resolve_replies`, `resolve_quick_checks`, `quick_check_commands`; column `settings.also_resolve_default`; widened CHECK on `activity_entries.kind`). See [data-model.md](data-model.md).

**Testing**: Vitest `unit` (pure code, GitHub write contracts on hand-written fixtures), `ai` (real git with a bare origin and the fake Copilot), `integration` (Postgres), Playwright e2e on the fixture stack (with a request log on the fixture GitHub server), axe, visual baselines for the dock and proposal box.

**Target Platform**: Web (mobile-first; 375 / 768 / 1280px), run locally on Windows.

**Project Type**: web-application (Next.js, local backend).

**Performance Goals**: LCP < 2.5s, CLS < 0.1, INP < 200ms (constitution VII). Diff building adds under 2 s per 20 proposals on a normal repository (git on a local worktree); the dock mounts after paint like the run panel and adds no work to first load. Selecting and approving are local state updates (INP).

**Constraints**: Copilot runs read-only in the detached worktree (XII); commit and push and every GitHub write only after a confirm that shows the exact content (XI); no force push; no token to git or Copilot (XIII); fixtures and local bare remotes only in automated tests (XIV, XV).

**Scale/Scope**: up to 20 targets per run, up to 20 targets and so up to 20 proposals per run; one user, one PR at a time.

## Constitution Check

*GATE: passes before Phase 0; re-checked after Phase 1 design (below).*

Source: `.specify/memory/constitution.md` (version 1.5.0).

- [x] **I. Spec first**: spec.md and this plan exist; decisions in research.md; no UI or logic before tasks.
- [x] **II. Single UI foundation**: Tailwind + shadcn/ui only. Sourcing order: (1) existing project components (`Button`, `Dialog`, `Checkbox`, `Textarea`, `Switch`, `Badge`, `ThreadBox` shell, `NoteShell`, `DraftBox` action row, `RunProgress`); (2) task T-UI searches the 21st MCP for a diff viewer with approve/reject actions before building the proposal box; its sign-in is a browser OAuth that a non-interactive session cannot finish (recorded the same way in features 004, 006, 007 and 011), so the task records that and goes to (3); (3) custom with project tokens.
- [x] **III. Tokens**: all values from `tokens.css` (existing classes such as `text-ink-2`, `text-muted`, `bw-hair`, `border-rule`, `bg-paper-2`, `rounded-card`); sky blue (AI) token as feature 008 uses it; no hardcoded colour, size or font; tokens and design.md untouched.
- [x] **IV. Hallmark gate**: sloplint `--render` planned for the PR files and conversation pages and `/setup/repositories`; zero FAIL, every REFLEX fixed or waived with a reason.
- [x] **V. Hairline**: not used (no hero, empty, onboarding or error screen is added).
- [x] **VI. Accessibility**: checkboxes with visible labels naming the comment; the dock is a labelled region; run and result messages in the existing live region; every proposal action is a button reachable by keyboard with `:focus-visible`; confirm dialogs trap focus (existing `Dialog`); diff text is real text with +/- also marked by a prefix character, not by colour alone; no new motion; axe on the PR page with a proposal and the dock open.
- [x] **VII. Responsive & performance**: the dock and proposal box reuse the responsive note and panel patterns; checked at 375/768/1280; no whole-library import; the diff view is plain preformatted text per file (no diff library).
- [x] **VIII. Quality & testing**: TS strict; unit, contract, ai, integration, e2e and visual tests mapped to every user story in [quickstart.md](quickstart.md); lint and format in CI.
- [x] **IX. Agents & tooling**: `.mcp.json` and `.vscode/mcp.json` untouched; no secret committed; component props verified from the repo's own source (no guessing); tools named: Vitest, Playwright, axe, Hallmark sloplint, 21st MCP (attempted).
- [x] **X. Spec Kit integration**: spec.md has Experience & Feel and Safety & Permissions; this plan has the UI Plan; tasks.md ends each page with the quality-gate tasks.
- [x] **XI. Human in the loop**: three separate confirms: approve per proposal, **Commit and push** confirm (message, branch, files, combined diff), reply confirm (final text and resolves). AI output is proposal-only; a no-change answer too. Every write is logged (`commit_pushed`, `thread_reply`, `thread_resolved`, `pr_comment`, `quick_check`) with its source proposal; failures are logged with `result: failed`.
- [x] **XII. Safe AI & git execution**: Copilot kind `fix` now uses the review tool list (read-only), a clean detached worktree, the existing timeout/limits, argument arrays, one recorded executable; PR text, comment text, paths and rule text only in the data block; edits are applied by the app through `resolveInsideWorktree`; pushes only through `pushHead` (`HEAD:<branch>`, never force, fork refused); commit runs `--no-verify` so repository hooks never start unattended; quick check and VS Code start only on a button press, as argument arrays with no shell (script wrappers refused).
- [x] **XIII. Local-first data & credentials**: no new credential; child processes (git, Copilot, quick check, VS Code) get `childEnv()` (quick check additionally loses `DATABASE_URL`); GitHub writes use the existing token with the existing `repo` scope; new tables hold no credential; schema changed by a versioned migration.
- [x] **XIV. GitHub integration contracts**: the three mutations live in the single GitHub module with Zod and hand-written fixture contract tests; e2e never reaches real GitHub (fixture server gets mutation cases and a request log); stale head and rate limits are handled explicitly (`stale_head`, `rate_limited` shown with retry time). Principle XIV's "single review" rule concerns line comments and is untouched.
- [x] **XV. Test data isolation**: automated tests use hand-written fixtures, local temporary repositories and bare remotes; the live proof (read-only fix answer shape and the mutations) is quickstart section 7, on `luongnguyentrinh-kms/TestPR` only and only on the user's explicit action; agents run none of it.

Post-design re-check (after Phase 1): still PASS. One deliberate deviation from the feature 005 record (the `fix` run kind becomes read-only) is an amendment, not a violation, and is recorded in `contracts/fix-answer.md`; Complexity Tracking is empty.

## UI Plan

| Component / Page | Source (project / 21st / custom) | Tokens used | Hairline? |
|------------------|----------------------------------|-------------|-----------|
| Resolve with AI button, target count and limit text (in `AiRunPanel`) | project: `Button`, existing run panel layout | `text-sm`, `text-ink-2`, existing | no |
| Target checkbox on thread panel entries, thread boxes, general comments, self-review findings | project: `Checkbox`, `Label` | `text-xs`, `text-muted` | no |
| `ProposalBox` (diff, explanation, reply draft, Approve / Reject / Edit diff / Regenerate) inside `ThreadBox`, timeline comment and `DraftBox` | project `NoteShell` and `DraftBox` action row first; 21st searched in T-UI; otherwise custom | AI sky token (as feature 008), `font-mono` code size token, `border-rule`, `bg-paper-2`, `rounded-card` | no |
| `ResolveDock` (state, combined diff by file, quick check result, buttons, Open in VS Code, Discard worktree) | custom on project `Button`, `Badge`, `<details>` pattern | `bw-hair`, `border-rule`, `text-ink-2`, `bg-paper-2` | no |
| Commit and push dialog | project `Dialog`, `Input`, `Textarea` | existing dialog tokens | no |
| Reply dialog (per target reply text, also-resolve checkbox, status per item) | project `Dialog`, `Textarea`, `Checkbox`, `Badge` | existing | no |
| Quick check field per repository (in `RepoPicker`) | project: `Input`, `Label`, `StatusNote` | `text-xs`, `text-muted` | no |
| "Pre-tick also resolve" switch (in `ScopeControls`) | project: `Switch`, `Label` | existing | no |
| Shortcut help rows for approve | project `ShortcutHelp` | existing | no |

**Tools & MCP servers used**: 21st MCP (searched, fallback recorded), Hallmark sloplint (`--render`), Playwright, axe, Vitest.

## Project Structure

### Documentation (this feature)

```text
specs/009-resolve-comments-flow/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── fix-answer.md        # amended `fix` run kind: tools, schema, validation
│   ├── github-writes.md     # three mutations, ledger and settle rules
│   └── actions-and-status.md # server actions, status route, UI contract
├── checklists/requirements.md
└── tasks.md                 # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── lib/
│   ├── resolve/
│   │   ├── schema.ts          # Zod: targets, answer, proposal view, status view, action inputs
│   │   ├── prompt.ts          # buildResolvePrompt (untrusted data blocks)
│   │   ├── edits.ts           # find/replace on text, uniqueness check, created files
│   │   ├── command.ts         # quick check command parser (no shell syntax)
│   │   ├── draft-text.ts      # commit message, reply and quote drafting
│   │   ├── state.ts           # proposal state machine, can-run/can-apply rules
│   │   └── view.ts            # status/stage labels for the panel
│   ├── ai/ (changed)          # run-args.ts, output-schema.ts, failures.ts, types.ts
│   └── review/keymap.ts (changed)  # approve action
├── server/
│   ├── resolve/
│   │   ├── run.ts             # startResolveJob, executeResolve, deps, cancel
│   │   ├── targets.ts         # read live threads/comments/findings into targets
│   │   ├── diffs.ts           # edits -> per-proposal git diff, restore
│   │   ├── apply.ts           # apply, back, combined diff, fingerprint
│   │   ├── commit.ts          # commit + push + stale checks + activity
│   │   ├── replies.ts         # draft, ledger, send, settle
│   │   ├── quick-check.ts     # runner + result store
│   │   ├── vscode.ts          # Open in VS Code
│   │   ├── store.ts           # Drizzle access
│   │   ├── status.ts          # readResolveStatus
│   │   ├── canned.ts          # fixture-stack deps
│   │   └── lifecycle.ts       # cleanup hook used by review/lifecycle.ts
│   ├── github/operations/thread-writes.ts (+ index.ts export)
│   ├── ai/ (changed)          # copilot-run.ts (fix = review profile), answer.ts
│   ├── review/ (changed)      # active-runs.ts keys, activity.ts kinds, lifecycle.ts cleanup
│   └── settings/ (changed)    # quick-check.ts (new), store.ts (also_resolve_default), repositories.ts
├── app/
│   ├── pr/resolve-actions.ts  # server actions (client boundary exempt)
│   ├── api/resolve/runs/[id]/route.ts
│   └── setup/actions.ts (changed)  # setQuickCheck, setAlsoResolveDefault
└── components/sections/
    ├── resolve/               # ResolveProvider, ProposalBox, ResolveDock, CommitDialog, ReplyDialog,
    │                          # TargetCheckbox, CombinedDiff, QuickCheckPanel
    ├── review/AiRunPanel.tsx (changed)
    ├── pr/ThreadPanel.tsx, ThreadBox.tsx, TimelineComment.tsx (changed)
    └── setup/RepoPicker.tsx, ScopeControls.tsx (changed)

drizzle/0006_resolve_flow.sql (+ meta)

tests/
├── unit/resolve/ …            # pure code
├── contract/github/thread-writes.test.ts
├── ai/resolve-*.test.ts       # real git, bare origin, fake Copilot
├── integration/resolve-*.test.ts
├── e2e/resolve-*.spec.ts
└── fixtures/github/…          # hand-written mutation responses
```

**Structure Decision**: One web application as in features 001 to 011. New server code sits in its own
`src/server/resolve/` module so `tests/ai/no-ui-entry.test.ts` keeps holding (UI and actions import only that
module, never `@/server/ai`), pure code in `src/lib/resolve/`, and UI in `src/components/sections/resolve/`.

## Complexity Tracking

No constitution violations to justify.
