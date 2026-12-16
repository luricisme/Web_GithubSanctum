# Implementation Plan: Linked Issues

**Branch**: `011-linked-issues` | **Date**: 2026-12-16 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/011-linked-issues/spec.md`

## Summary

On a repository where I tick "Fetch linked Jira issues", pressing Review with AI first runs a new stage
"Loading linked issues". The server finds issue keys in the PR (file names, diff lines, branch, title,
`/browse/KEY` links), loads each issue with its comments and links from Jira, loads the issues linked to
them one step further, adds Zephyr test steps for Test issues when Zephyr values exist, and writes each as
`issues/<KEY>.md` in the run's own prompt folder. The prompt lists them as untrusted data; my own rules decide
whether the AI reads them. The loaded set is saved on the run row so a retry reuses it, and the run panel
shows the keys before the run and the loaded, open-defect and failed issues after it.

Approach, in one line per layer:

- **Pure, shared** (`src/lib/issues/`): key finding, issue-to-Markdown, open-defect rule, per-batch filtering,
  view types. No I/O, unit-tested with invented keys.
- **Integration module** (`src/server/issues/`): Jira REST and Zephyr Squad behind one typed module, Zod on every
  response, 4 requests at a time, one 60-second budget, a typed result that never throws for one bad issue.
- **Run** (`src/server/review/run.ts`, `copilot-run.ts`): new stage `issues`, a `fetchIssues` dependency, a
  snapshot column on `review_runs`, issue files written next to `prompt.md`. No Copilot flag changes.
- **Prompt** (`src/lib/ai/review-prompt.ts`): a "Linked issues" block inside the untrusted-data markers and one
  generic sentence in the Task.
- **Setup and panel**: a Jira row in Connections, a per-repository checkbox in the Repositories picker, one line
  and one result list in the run panel.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (pinned in `.nvmrc`)

**Primary Dependencies**: Next.js (App Router, server actions and route handlers as the local backend), Tailwind CSS v4, shadcn/ui (existing `Checkbox`, `Badge`), Zod, npm. No new dependency: Jira and Zephyr are called with the platform `fetch`; the Zephyr JWT (HS256) and its request hash use `node:crypto`.

**Storage**: Local PostgreSQL via Drizzle, one new migration `0005_linked_issues.sql`: a table `linked_issue_repos` and a `linked_issues` jsonb column on `review_runs` (see [data-model.md](data-model.md)).

**Testing**: Vitest unit (pure code, JWT vectors, text conversion), Vitest contract tests for `src/server/issues/` against hand-written fixtures, Vitest integration (run, store, retry, env scrub), Playwright e2e on the fixture stack, axe, visual baselines for the changed Setup rows and the run panel.

**Target Platform**: Web (mobile-first; 375 / 768 / 1280px), run locally on Windows.

**Project Type**: web-application (Next.js, local backend).

**Performance Goals**: LCP < 2.5s, CLS < 0.1, INP < 200ms (constitution VII). Loading 20 issues plus links adds at most 15 s to a run (SC-004); the stage is capped at 60 s (FR-014). The pre-run keys line must not delay the panel: it is computed inside the existing `getRunPanel` call and only for a repository that is on, from the same PR files the run reads (a best-effort preview: if GitHub cannot be read the line says the keys will be looked up at run time).

**Constraints**: Jira and Zephyr are read-only; credentials never leave the server (XIII); Copilot arguments unchanged (XII); no real Jira in tests (XIV, XV).

**Scale/Scope**: up to 20 found keys and 50 linked issues per run; one user, one machine.

## Constitution Check

*GATE: passes before Phase 0; re-checked after Phase 1 design (below).*

Source: `.specify/memory/constitution.md` (version 1.5.0).

- [x] **I. Spec first**: spec.md and this plan exist; design decisions in research.md and docs/product.md D24; no UI or logic before tasks.
- [x] **II. Single UI foundation**: Tailwind + shadcn/ui only. Sourcing order followed: (1) project components first (`Checkbox`, `Label`, `Badge`, `ConnectionRow`, `StatusNote`, `RunProgress`); (2) for the one new component, `LinkedIssues.tsx`, task T052 searches the 21st MCP for a status list with a disclosure before building anything, and adapts what it pulls to the tokens; the 21st sign-in is a browser OAuth that a non-interactive session cannot complete (recorded the same way in features 004, 006 and 007), so if the search is unavailable T052 records that in the task and goes to (3); (3) custom with project tokens.
- [x] **III. Tokens**: all values from `tokens.css` (existing classes such as `text-ink-2`, `text-muted`, `bw-t-hair`); no hardcoded colour, size or font; tokens and design.md untouched.
- [x] **IV. Hallmark gate**: sloplint `--render` planned for `/setup/connections`, `/setup/repositories` and the PR files page (run panel); zero FAIL, every REFLEX fixed or waived with a reason.
- [x] **V. Hairline**: not used (no hero, empty, onboarding or error screen is added).
- [x] **VI. Accessibility**: the checkbox has a visible label and a stated reason when locked (`aria-describedby`); the new list is a real `<ul>`; the keys line and the result are in the existing live region of the panel; `:focus-visible` from existing controls; no motion added; axe on the three pages.
- [x] **VII. Responsive & performance**: new rows reuse the existing responsive rows; checked at 375/768/1280; no whole-library import (no new library).
- [x] **VIII. Quality & testing**: TS strict; unit, contract, integration, e2e and visual tests listed in [quickstart.md](quickstart.md) and mapped to each user story; lint and format in CI.
- [x] **IX. Agents & tooling**: `.mcp.json` and `.vscode/mcp.json` untouched; no secret committed (`.env.example` gets empty placeholders); no component API guessed because only existing project components are used. Tools named: Playwright, Hallmark sloplint, axe, Vitest.
- [x] **X. Spec Kit integration**: spec.md has Experience & Feel and Safety & Permissions; this plan has the UI Plan; tasks.md will end each page with the quality-gate tasks.
- [x] **XI. Human in the loop**: no new GitHub, git, Jira or Zephyr write. Findings that use the issues land in the local draft like any other and nothing is posted until I submit (feature 007).
- [x] **XII. Safe AI & git execution**: Copilot flags, tool allowlist, timeout, worktree and argument arrays unchanged. Issue text is untrusted: it sits only in files inside the run's prompt folder (already `--add-dir`, already deleted after the run) and inside the prompt's data markers. File names are built only from keys that match a strict pattern, and the write goes through a guard that refuses anything else. Copilot gets no Jira access.
- [x] **XIII. Local-first data & credentials**: Jira and Zephyr values are read by the server from the gitignored `.env`, shown to no one, stored nowhere, added to the child-process scrub list (`childEnv()`); `.env.example` gets empty placeholders; the new table and column hold no credential; schema changed by a versioned migration.
- [x] **XIV. Integration contracts**: Jira and Zephyr go through one typed module `src/server/issues/` with Zod-parsed responses and contract tests on hand-written fixtures; e2e never calls real Jira (the fixture stack replaces it); the GitHub module is untouched.
- [x] **XV. Test data isolation**: automated tests use invented keys (`ABC-7`, `AUTO-9`) and hand-written fixtures; the one live try uses an issue the user names, with the draft test repository in `docs/test-repository.md`, on the user's explicit action.

Post-design re-check (after Phase 1): still PASS. No principle is violated, so Complexity Tracking is empty.

## UI Plan

| Component / Page | Source (project / 21st / custom) | Tokens used | Hairline? |
|------------------|----------------------------------|-------------|-----------|
| Jira row in Connections (`JiraRow`, in `src/app/setup/connections/page.tsx`) | project: `ConnectionRow`, `StatusNote`, existing `*Text()` status helpers | `text-ink-2`, `text-sm`, existing row tokens | no |
| "Fetch linked Jira issues" checkbox per repository (in `RepoPicker`) | project: `Checkbox`, `Label`, `StatusNote` | `text-xs`, `text-muted`, `text-ink-2` | no |
| Linked-issues line and result list (new `LinkedIssues.tsx` inside the run panel) | project `Badge` and `<details>` pattern first; 21st MCP searched in T052 (adapted to tokens if used, reason recorded if unavailable); otherwise custom, project tokens only | `text-sm`, `text-ink-2`, `text-muted`, `bw-t-hair`, `border-rule` | no |
| Stage label "Loading linked issues" (`RunProgress`) | project: one entry added to the existing stage map | none new | no |

**Tools & MCP servers used**: Playwright (e2e, visual), axe (accessibility), Hallmark sloplint (`node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render`), Vitest. The 21st MCP is searched once, for `LinkedIssues.tsx` (T052); every other part is a variation of an existing project component.

## Project Structure

### Documentation (this feature)

```text
specs/011-linked-issues/
├── plan.md                         # This file
├── research.md                     # Phase 0
├── data-model.md                   # Phase 1
├── quickstart.md                   # Phase 1
├── contracts/
│   ├── jira-module.md              # src/server/issues/ operations, credentials, errors, fixtures
│   ├── run-and-prompt.md           # run stage, snapshot, issue files, prompt block, retry
│   └── setup-and-panel.md          # setting, Jira row, panel line, server actions and payload
├── checklists/requirements.md
└── tasks.md                        # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
src/
├── lib/
│   ├── env.ts                          # + getJiraCredentials(), getZephyrCredentials(), jiraApiBaseUrl override
│   └── issues/                         # NEW, pure
│       ├── keys.ts                     # find keys in files, diff lines, branch/title/body
│       ├── schema.ts                   # IssueSnapshot, LoadedIssue, view types (Zod)
│       ├── markdown.ts                 # LoadedIssue -> issues/<KEY>.md text; safeIssueFileName()
│       ├── defects.ts                  # isOpenDefect()
│       ├── batch.ts                    # issuesForBatch(): ties to files + untied
│       └── status.ts                   # Jira row text from a closed status
├── lib/ai/review-prompt.ts             # + issues block and one Task sentence
├── lib/ai/run-args.ts                  # unchanged (asserted by a test)
├── lib/review/actions.ts               # RunPanelData.linkedIssues, RunStatusView.issues
├── lib/review/run-status.ts            # + failure sentences for the issues stage
├── server/
│   ├── exec.ts                         # + Jira/Zephyr names in the scrub list
│   ├── db/schema.ts                    # + linkedIssueRepos, reviewRuns.linkedIssues
│   ├── issues/                         # NEW, the one Jira/Zephyr module (XIV)
│   │   ├── index.ts                    # public surface: checkJira, fetchLinkedIssues
│   │   ├── client.ts                   # credentials, Basic auth, base URL, timeout, error mapping
│   │   ├── jira.ts                     # issue, JQL one step, myself
│   │   ├── zephyr.ts                   # accountId, JWT, qsh, test steps with paging
│   │   ├── schemas.ts                  # Zod for every response used
│   │   ├── plain.ts                    # wiki markup / ADF -> plain text
│   │   ├── load.ts                     # orchestration: 4 at a time, 60 s, one step, caps, failures
│   │   └── README.md                   # contract summary, like src/server/github/README.md
│   ├── connections/jira.ts             # checkJira() for the Setup row
│   ├── settings/linked-issues.ts       # read/write linked_issue_repos
│   ├── review/run.ts                   # stage "issues", deps.fetchIssues, snapshot, retry reuse
│   ├── review/canned.ts                # fixture-stack fetchIssues
│   ├── review/status.ts                # + issues in RunStatusView
│   └── ai/copilot-run.ts               # + files?: {name, text}[] written beside prompt.md
├── app/setup/
│   ├── actions.ts                      # + setLinkedIssues(owner, name, on)
│   ├── connections/page.tsx            # + JiraRow
│   └── repositories/page.tsx           # passes the on-set and the Jira state to the picker
├── app/pr/review-actions.ts            # getRunPanel adds linkedIssues
├── components/sections/
│   ├── setup/RepoPicker.tsx            # + checkbox per repository
│   ├── review/LinkedIssues.tsx         # NEW: keys line, result list
│   ├── review/RunProgress.tsx          # + stage label
│   └── review/AiRunPanel.tsx           # renders LinkedIssues
drizzle/0005_linked_issues.sql          # NEW migration
.env.example                            # + empty Jira/Zephyr placeholders

tests/
├── unit/issues/                        # keys, markdown, defects, batch, plain, jwt-qsh, status text
├── unit/review/                        # prompt with 0/1/many issues, batch filtering
├── unit/exec-env.test.ts               # + Jira/Zephyr scrubbed
├── contract/issues/                    # src/server/issues/ against tests/fixtures/issues/
├── fixtures/issues/                    # hand-written Jira and Zephyr responses (invented keys)
├── ai/run-args.test.ts                 # + arguments unchanged
├── ai/hostile-input.test.ts            # + hostile issue text and key-shaped file names
├── integration/issues-store.test.ts    # linked_issue_repos, migration
├── integration/review-run.test.ts      # + issues stage, failures, retry reuse, off = no call
└── e2e/linked-issues.spec.ts           # Setup tick, panel line, result list (fixture stack)
```

**Structure Decision**: the existing single Next.js project. Pure logic goes in `src/lib/issues/` (importable by client components and tests, like `src/lib/review/`); everything that holds a credential or calls the network goes in `src/server/issues/`, the single module of Principle XIV, imported only from `src/server`, server actions and route handlers. An ESLint boundary rule (as for `src/server/github/`) keeps client code from importing it.

## Complexity Tracking

No constitution violation; nothing to justify.
