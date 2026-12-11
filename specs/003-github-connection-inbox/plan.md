# Implementation Plan: GitHub Connection and PR Inbox

**Branch**: `003-github-connection-inbox` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-github-connection-inbox/spec.md`

## Summary

Turn the mock inbox from Feature 002 into the real one. A server-side fetch reads every open PR
involving the user from GitHub (classic token from `.env`, read-only), stores the result in the
local PostgreSQL database, and the home page renders from that store. A background service inside
the same Next.js process runs the fetch daily at 06:00 (with catch-up), sends a counts-only
Windows notification, and is started at Windows sign-in together with the database. A new Setup
page (Connections, Schedule, Repositories) holds every setting.

Seven decisions shape the design (details in [research.md](./research.md)):

1. **Fetch everything, filter when showing.** GitHub search accepts at most 256 characters and 5
   boolean operators, so hidden or selected repositories cannot become search qualifiers. Each
   fetch stores all PRs involving me; scope, hidden/selected lists and "keep reviewed PRs" are
   applied when reading. Settings therefore take effect at once, with no fetch (spec FR-016).
2. **One long-running local process.** `next start` bound to `127.0.0.1` is the app, the scheduler
   and the notifier. The scheduler starts from `src/instrumentation.ts`; a 60-second heartbeat that
   compares wall-clock time survives sleep and daylight-saving changes, where one long timer would not.
3. **Windows sign-in start through the per-user `Run` registry key**, written by the app or by an
   npm script, pointing at one PowerShell script that starts Podman, the database and `next start`.
   No administrator rights, no service installer, no new dependency.
4. **Octokit behind the existing transport.** `@octokit/core` gets a `fetch` that forwards to
   `githubFetch`, so the module stays the only way out. GraphQL does
   the PR search, REST lists repositories (paged by `page` number, not by `Link` headers, so the
   same code runs against the local fixture server). No auto-retry plugin: rate limits are reported, never looped.
5. **Typed, plain-words failures.** Every GitHub, database and tool failure becomes a small closed
   set of error codes with fixed user text; raw messages, URLs and tokens never reach the UI or logs.
6. **The home page is a server component over stored data.** Rows, labels and relative times are
   computed on the server (with an injectable clock) and passed to the existing client inbox, so
   opening it needs no network (SC-001) and screenshots stay stable.
7. **A fixture stack for every CI job that runs the app.** One script starts a local fixture GitHub
   server, migrates and seeds the database through the real fetch code, then runs `next start`.
   Playwright, Lighthouse and the Hallmark gate all use it; none reaches the real GitHub API.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (`.nvmrc`)

**Primary Dependencies**: Next.js 16.5 (App Router, server actions, `instrumentation.ts`,
`proxy.ts`), React 19, Tailwind v4, shadcn/ui, Zod 4, Drizzle ORM + `postgres`. New: `@octokit/core`
(constitution Technology Stack names Octokit). No scheduler,
notification or autostart library: Node timers, PowerShell and `reg.exe` cover them (research R2,
R3, R4). shadcn component added: `label`; the others already exist.

**Storage**: Local PostgreSQL via Drizzle. One versioned migration `0001_inbox` adds five tables
([data-model.md](./data-model.md)). `DATABASE_URL` as in Feature 001. The GitHub token is **not**
stored: it is read from `GITHUB_TOKEN` in the gitignored `.env`.

**Testing**: Vitest `unit` (schedule maths, scope filter, diff counts, mappers, error mapping,
tool parsers, env handling), Vitest `integration` against real PostgreSQL (fetch run, atomic
replace, locking, catch-up, settings), contract tests on recorded GitHub fixtures
([contracts/github-operations.md](./contracts/github-operations.md)), Playwright e2e on the fixture
stack, axe in both themes, visual baselines, Lighthouse CI, Hallmark sloplint.

**Target Platform**: Windows 11 for the background features (sign-in start, toast); the web UI,
fetch and tests are platform-neutral. CI runs on Linux; Windows-only code sits behind small
interfaces that tests replace.

**Project Type**: web-application (single Next.js project, as in 001 and 002).

**Performance Goals**: LCP < 2.5 s, CLS < 0.1, INP < 200 ms on `/` and on each Setup section. The
inbox opens from stored data in < 1 s with no network (SC-001). Connection checks run in parallel
with a 10 s timeout each and stream into reserved space, so the page never shifts.

**Constraints**: Read-only toward GitHub (SC-004). Token never in the browser, database, logs,
notifications, error text or child-process environment (SC-005). Listens on loopback only and
accepts only loopback `Host` headers (FR-032). Commands use argument arrays and a timeout. No
token, no real GitHub and no real Windows API in tests.

**Scale/Scope**: One user, up to ~1,000 open PRs (GitHub search returns at most 1,000 results per
query; beyond that the run reports a partial result) and up to a few thousand repositories. 3 new
pages, ~12 new components, 3 route/action modules, 1 migration.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Source: `.specify/memory/constitution.md` (v1.2.0).

- [x] **I. Spec first**: PASS. `spec.md` (clarified) and this plan exist before code. Two points
  where planning changed the spec's wording were written back into `spec.md` first: FR-016 (no
  fetch on a settings change) and FR-004 (what "git credentials work" and "Copilot signed in" can
  prove without writing or prompting). `docs/product.md` D17 says scope "maps to search
  qualifiers"; the user-visible behaviour is unchanged, only the mechanism (R1), so a one-line note
  is added to D17 in the same PR.
- [x] **II. Single UI foundation**: PASS. Tailwind + shadcn only; new shadcn component `label`;
  everything else reuses `components/ui`. Sourcing order for each new component is in the UI Plan.
  21st MCP needs browser OAuth that this session cannot do, so it is skipped and recorded, as in 002.
- [x] **III. Tokens**: PASS. No token or `design.md` change (spec FR-029, SC-010). Notices reuse
  existing roles (`--color-ci-pending*`, `--color-ci-failing*`, `--color-label-changed*`), always
  with text and an icon, never color alone. `design.md` documents those roles for CI and labels
  only, so the reuse is recorded in a component comment and confirmed by `/hallmark audit` (tasks
  T114, T116); if the audit finds the meaning too far from CI, a dedicated design spec is opened
  rather than changing tokens here. `check:tokens` stays in CI over the new files.
- [x] **IV. Hallmark gate**: PASS (planned). The gate wrapper is extended to `/setup/*` and the
  new inbox states; zero FAIL; REFLEX fixed or waived with a reason. Hallmark does not touch tokens.
- [x] **V. Hairline**: PASS. No new figure. The four inbox empty states keep the one figure via the
  single wrapper; the new `service-down` state and all Setup pages show none. `check:hairline` stays.
- [x] **VI. Accessibility**: PASS (planned). WCAG 2.2 AA; labelled controls; status changes
  announced with `role="status"`/`aria-live`; visible `:focus-visible`; forced-colors safe; axe on
  every new view in both themes.
- [x] **VII. Responsive & performance**: PASS (planned). Mobile-first; 375/768/1280 baselines; the
  Lighthouse run covers `/`, `/setup/connections`, `/setup/schedule`, `/setup/repositories`.
  `@octokit/*` is server-only and never reaches a client bundle (`check:bundle` on the build output).
- [x] **VIII. Quality & testing**: PASS (planned). Every user story maps to tests in the table
  under [quickstart.md](./quickstart.md); pure logic has unit tests; DB behaviour has integration tests.
- [x] **IX. Agents & tooling**: PASS. No secret is committed; `.env.example` gains an empty
  `GITHUB_TOKEN=` line and a comment. `.mcp.json` and `.vscode/mcp.json` are untouched. Octokit
  and Next.js APIs are read from the installed packages and `node_modules/next/dist/docs`, not guessed.
- [x] **X. Spec Kit integration**: PASS. Spec has "Experience & Feel" and "Safety & Permissions";
  this plan has "UI Plan"; `tasks.md` will end each page with sloplint, accessibility and visual tasks.
- [x] **XI. Human in the loop**: PASS. No GitHub or git write exists. The only writes are to the
  local database, the per-user `Run` registry value (only from the Schedule toggle, the explicit
  `npm run service:install`, or once as the stored default on first run), and a temporary probe file
  inside the folder the user designated as repos folder. Each is shown in the UI.
- [x] **XII. Safe AI & git execution**: PASS. No AI run, no worktree, no clone, no push. Commands
  (`gh`, `git ls-remote`, `copilot --version`, `reg`, `powershell`, `podman`) use argument arrays
  and timeouts; owner/name come from a Zod-validated pattern; the child environment has the token
  removed ([contracts/background-service.md](./contracts/background-service.md)).
- [x] **XIII. Local-first data & credentials**: PASS. Token read server-side from `.env` only,
  scopes `repo` and `read:org` only (extra scopes are flagged), never stored or logged. Git and
  Copilot CLI use their own sign-ins and get no token. New tables come only through a versioned
  migration with the documented schema in `data-model.md`. Loopback binding and `Host` allowlist added.
- [x] **XIV. GitHub integration contracts**: PASS. All access goes through `src/server/github/`
  (transport, Octokit adapter, typed operations, Zod-validated responses). Contract tests replay
  recorded fixtures; e2e talks to the local fixture server only. Rate limits are handled
  explicitly. Line-comment rules are N/A (no review is posted).

**Post-design re-check (after Phase 1)**: all items unchanged; no violation, Complexity Tracking is
empty. Follow-ups the design makes visible, none a violation:

- XI: the `Run` registry write and the probe file are the first writes outside the database. They
  are listed in the Setup UI and in `contracts/background-service.md` so they stay reviewable.
- II: if the user later signs in to 21st, `PrRow` and the Setup panels are the places worth a check.
- R6 (Copilot sign-in) rests on a non-secret field in Copilot CLI's own config file; if a later CLI
  version changes it, the check degrades to "not verified", never to a false "signed in".

## UI Plan

| Component / Page | Source | Tokens used | Hairline? |
|------------------|--------|-------------|-----------|
| `InboxScreen` (CHANGED: takes server data, no sample data) | project | unchanged | no |
| `InboxHeader` (CHANGED: real last-fetched time, `RefreshButton`) | project | type, spacing, `--color-muted` | no |
| `RefreshButton` (NEW, client) | project `Button`; polls status | `--color-accent`, motion tokens | no |
| `FetchNotice` (NEW: out of date, partial, rate limited) | custom, project tokens | `--color-ci-pending*`, `--color-ci-failing*`, `--color-label-changed*` | no |
| `InboxState` (CHANGED: real links, new `service-down`) | project | unchanged | the 4 empty states keep one figure; `service-down` none |
| `PrRow` (CHANGED: real "open on GitHub" link, no `new` badge) | project | unchanged | no |
| `SetupLayout` + `SetupNav` (NEW) | custom, project tokens | `--color-rule`, `--color-ink`, `--color-accent`, `--color-focus` | no |
| `ConnectionsPanel` (GitHub, Git, Copilot CLI rows) | custom, composes `Badge`, `Button` | state roles as text + icon | no |
| `SchedulePanel` (time, sign-in start, open in browser, notifications, last/next run) | custom, composes `Switch`, `Input`, `Label`, `Button` | `--color-rule`, `--color-focus` | no |
| `RepositoriesPanel` (scope, keep-reviewed, repos folder) | custom, composes `Select`, `Switch`, `Input` | `--color-rule` | no |
| `RepoPicker` (grouped, searchable "Shown" toggles, add by name) | custom, composes `Input`, `Switch`, `Badge`; native `<details>` per owner | `--color-paper-2`, `--color-rule` | no |
| `StatusNote` (inline `role="status"` result of a check or save) | custom | `--color-ci-*`, `--color-destructive*` as text + icon | no |
| `Label` | shadcn `label` (added) | `--color-ink` | no |

**Tools & MCP servers used**: Hallmark (sloplint gate, `/hallmark audit`), shadcn CLI (`label`),
Playwright (e2e, axe, visual), Lighthouse CI, Drizzle Kit (migration). 21st MCP: not used (needs
browser sign-in not available in this session).

## Project Structure

### Documentation (this feature)

```text
specs/003-github-connection-inbox/
├── plan.md                         # This file
├── research.md                     # Phase 0
├── data-model.md                   # Phase 1
├── quickstart.md                   # Phase 1
├── contracts/
│   ├── github-operations.md        # Module surface, queries, mapping, errors, fixture changes
│   ├── inbox-data-and-states.md    # View model, state derivation, refresh protocol
│   ├── setup-page.md               # Routes, sections, server actions, validation
│   ├── background-service.md       # Scheduler, catch-up, notification, sign-in start, loopback, tool runner
│   └── ci-checks.md                # Fixture stack, CI job changes, new checks
├── checklists/requirements.md
└── tasks.md                        # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
src/
├── instrumentation.ts                 # NEW: starts the background service (Node runtime, not at build)
├── proxy.ts                           # NEW: rejects any Host that is not loopback (FR-032)
├── app/
│   ├── actions.ts                     # NEW: startRefresh() server action (used by the inbox)
│   ├── page.tsx                       # CHANGED: server component, loads InboxView, keeps ?state=
│   ├── api/fetch/status/route.ts      # NEW: GET read-only run status for polling
│   └── setup/
│       ├── layout.tsx                 # NEW: side navigation + main landmark
│       ├── page.tsx                   # NEW: redirects to /setup/connections
│       ├── actions.ts                 # NEW: server actions (settings, rules, repos folder, autostart, test notification)
│       ├── connections/page.tsx       # NEW
│       ├── schedule/page.tsx          # NEW
│       └── repositories/page.tsx      # NEW
├── components/sections/
│   ├── inbox/                         # CHANGED: InboxScreen, InboxHeader, InboxState, PrRow; NEW RefreshButton, FetchNotice
│   └── setup/                         # NEW: SetupNav, ConnectionsPanel, SchedulePanel, RepositoriesPanel, RepoPicker, StatusNote
├── components/ui/label.tsx            # NEW (shadcn)
├── lib/
│   ├── env.ts                         # CHANGED: getGithubToken(), getRuntimeConfig(); DATABASE_URL rule unchanged
│   ├── inbox/                         # CHANGED: schema.ts (row view model), state.ts (+service-down); NEW messages.ts (failure vocabulary); sample-data kept for tests only
│   └── settings/
│       ├── schema.ts                  # NEW: Zod for settings, owner/name patterns, repos-folder path
│       ├── repositories.ts            # NEW: pure grouping and "Shown in inbox" state for the picker
│       └── schedule.ts                # NEW: pure maths: most recent / next instant, isDue
└── server/
    ├── clock.ts                       # NEW: now() with a fixture override (fixture mode only); all run timestamps use it
    ├── exec.ts                        # NEW: runCommand(file, args[], {timeoutMs}); strips GITHUB_TOKEN
    ├── log.ts                         # NEW: logSafe() redacts token-shaped strings
    ├── github/                        # CHANGED: client.ts (Octokit over githubFetch, getConfiguredClient), schemas.ts, errors.ts,
    │                                  #          operations/{viewer,repositories,pull-requests}.ts, map.ts, index.ts
    ├── db/schema.ts                   # CHANGED: five tables
    ├── inbox/                         # NEW: fetch-run.ts, store.ts, scope.ts, diff.ts, view.ts
    ├── settings/                      # NEW: store.ts (settings and rules), repositories.ts (picker data)
    ├── connections/                   # NEW: github.ts, git.ts, copilot.ts, repos-folder.ts
    └── background/                    # NEW: index.ts, scheduler.ts, autostart.ts, notifier.ts, lock.ts

drizzle/0001_inbox.sql                 # NEW: generated by drizzle-kit
vitest.config.mts                      # CHANGED: unit project also includes tests/contract/**
eslint.config.mjs                      # CHANGED: server-import rule narrowed to client code (see Structure Decision)
.env.example                           # CHANGED: empty GITHUB_TOKEN placeholder + comment
package.json                           # CHANGED: deps; start/dev bound to 127.0.0.1; stack:fixture, service:*, check:bundle scripts
lighthouserc.json                      # CHANGED: starts the fixture stack; adds /setup/* URLs
.github/workflows/ci.yml               # CHANGED: postgres service on e2e, visual, perf, sloplint; check:bundle step
scripts/
├── check-bundle.mjs                   # NEW: no Octokit, token name or server path in client files
├── setup-pages.mjs                    # NEW: SETUP_PAGES list for the Hallmark gate
├── fixture-stack.ts                   # NEW: fixture GitHub server + migrate + seed + next start (CI and local)
├── windows/start-background.ps1       # NEW: Podman + database + (build if missing) + next start, hidden
└── service.ts                         # NEW: npm run service:install | service:uninstall | service:status (run by tsx, shares autostart.ts)

tests/
├── unit/                              # NEW: schedule, scope, diff, mappers, errors, exec env, parsers, settings schema
├── integration/                       # NEW: fetch-run, replace-atomic, lock, catch-up, settings store
├── contract/github/                   # NEW: operations replayed from fixtures (incl. rate limit, SSO, scopes)
├── fixtures/github/                   # CHANGED: GraphQL fixtures matched by operation name; SSO header allowed
├── support/
│   ├── github-fixture-server.ts       # NEW: local HTTP server for e2e, with a control endpoint
│   └── seed-from-sample.ts            # NEW: builds fixture responses from the 002 sample set
└── e2e/                               # NEW/CHANGED: inbox, setup-connections, setup-schedule, setup-schedule-signin, setup-repositories,
                                       #   loopback, states, a11y, visual, keyboard, responsive (stateful tests run last);
                                       #   helpers/stack.ts (resetStack, setFixtureMode)
```

**Structure Decision**: Keep the single Next.js project. Server-only code is under `src/server/`.
The ESLint rule from Feature 001 blocks every `src/app` file except route handlers from importing
it; this feature narrows that to what it was meant to protect: client code. `eslint.config.mjs`
now allows `page.tsx`, `layout.tsx`, `actions.ts` and `route.ts` under `src/app` to import
`src/server` (they run on the server and are the only entry points), and blocks `src/components/**`
and any file with `"use client"`. Feature 001's rule that the page must still render with no
`.env` or database (its FR-008a) is kept differently: the page loader catches a missing `.env` or
an unreachable database and renders the `service-down` state. A new `check:bundle` script fails CI
if the built client files mention `@octokit`, `GITHUB_TOKEN` or `src/server`. Pure logic that both
server and tests need (schedule maths, settings schemas, view-model types) sits in `src/lib/` so
it is unit-testable without a database or React.

## Complexity Tracking

No Constitution Check violations. Nothing to justify.
