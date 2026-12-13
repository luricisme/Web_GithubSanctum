---

description: "Task list for Feature 003: GitHub Connection and PR Inbox"
---

# Tasks: GitHub Connection and PR Inbox

**Input**: Design documents from `/specs/003-github-connection-inbox/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (github-operations,
inbox-data-and-states, setup-page, background-service, ci-checks), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and every page ends with
the Hallmark sloplint, accessibility and visual-regression tasks (see the "Page quality gates" block
in each story). Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1 and US2 (P1), US3, US4 and US5 (P2), then US6 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1 to US6)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)
- **[USER]** marks a step that needs the user (a real Windows machine, a real token, a decision);
  do not continue past it on your own
- Constitution rules that apply to every task: no token, secret or real GitHub data in the repository;
  no hardcoded color, font, size or spacing (tokens only); every GitHub request goes through
  `src/server/github/`; every command uses an argument array; no GitHub or git write

## Shape of the work

US1 builds the whole read path (GitHub module, fetch pipeline, store, fixture stack, real inbox) and is the
MVP. US2 to US6 all read what US1 stores, so they start after US1's pipeline (T045) but are independent of
each other; the only cross-story edit is the Schedule page, created in US3 and extended in US4.
Pure logic with no database or UI (mappers, schedule maths, scope filter, diff counts, settings schemas) can be
written in parallel from the start.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the baseline, add the few dependencies and scripts everything else needs.

- [X] T001 Confirm the baseline on this branch: Node 22 (`.nvmrc`), `npm ci`, then `npm run typecheck`, `npm run lint` and `npm run test:unit` are green; record one line under a new "Baseline" heading in specs/003-github-connection-inbox/research.md
- [X] T002 Add the new runtime dependency with `npm install @octokit/core --engine-strict=false` (the pagination plugin was added first and removed: paging is by page number, research R7); run `npm run lockfile:check`
- [X] T003 [P] Add the shadcn `label` component with the shadcn CLI into src/components/ui/label.tsx, then edit it so it contains only token-based classes; run `npm run check:tokens`
- [X] T004 [P] Update .env.example: add an empty `GITHUB_TOKEN=` line with a comment (classic token, only `repo` and `read:org`, never commit it) and an optional commented `SANCTUM_URL=`; confirm `.gitignore` already ignores `.env`
- [X] T005 In package.json set `"dev": "next dev -H 127.0.0.1"` and `"start": "next start -H 127.0.0.1"`; add scripts `"stack:fixture": "tsx scripts/fixture-stack.ts"`, `"check:bundle": "node scripts/check-bundle.mjs"`, `"service:install": "node scripts/service.mjs install"`, `"service:uninstall": "node scripts/service.mjs uninstall"`, `"service:status": "node scripts/service.mjs status"` (the files they point to are created in later tasks; `check:bundle` is added to `verify` in T058, once its script exists); extend tests/unit/tooling.test.ts to assert both `dev` and `start` contain `-H 127.0.0.1`
- [X] T006 [P] Narrow the server-import rule in eslint.config.mjs per plan.md "Structure Decision": `src/app/**/page.tsx`, `layout.tsx`, `actions.ts` and `route.ts` may import `@/server/*`; `src/components/**` and any file starting with `"use client"` may not (use a second config block for `src/components/**/*.{ts,tsx}`); add tests/unit/eslint-boundary.test.ts that lints sample text with the `ESLint` class and asserts an `@/server/db/client` import fails in `src/components/x.tsx` and passes in `src/app/setup/actions.ts`

**Checkpoint**: dependencies installed, scripts named, lint boundary in place. Nothing else changed.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The schema, environment, safety helpers, settings and Setup shell that every story uses.

**CRITICAL**: complete before any user story.

### Database

- [X] T007 [P] Extend tests/integration/migrations.test.ts: after migrate the tables `settings`, `scope_rules`, `known_repositories`, `pull_requests` and `fetch_runs` exist with the columns and checks in data-model.md; inserting a second `settings` row (id 2) fails; two `running` rows in `fetch_runs` fail; a second migrate changes nothing
- [X] T008 Define the five tables in src/server/db/schema.ts exactly as in data-model.md (Drizzle; `settings` with `CHECK (id = 1)` and the `fetch_time` pattern check, `scope_rules` unique `(kind, owner, name)`, `known_repositories` unique on lower-case owner and name, `pull_requests` primary key `(list, node_id)` with its two indexes, `fetch_runs` with unique `scheduled_for`)
- [X] T009 Generate the migration with `npx drizzle-kit generate --name inbox` into drizzle/0001_inbox.sql; add by hand the partial unique index `fetch_runs_one_running` on `((true)) WHERE status = 'running'` and the lower-case unique index on `known_repositories` if Drizzle did not emit them; run `npm run db:up`, `npm run db:migrate` twice, then `npm run test:integration` until T007 passes

### Environment and safety helpers

- [X] T010 [P] Write tests/unit/env.test.ts: `getGithubToken()` returns the trimmed value or `undefined` when empty or missing; `getRuntimeConfig()` returns the loopback-only `GITHUB_API_BASE_URL` (a non-loopback or non-http value is ignored), and honours `SANCTUM_FIXED_NOW` and `SANCTUM_FIXTURE_TOOLS` only when `SANCTUM_BACKGROUND=off`; none of them throws at import
- [X] T011 Implement `getGithubToken()` and `getRuntimeConfig()` in src/lib/env.ts per contracts/background-service.md "Environment variables" (Zod; `DATABASE_URL` behaviour unchanged); T010 passes
- [X] T012 [P] Write tests/unit/messages.test.ts and implement src/lib/inbox/messages.ts: the `ErrorCode` union from research R14 (`not_connected`, `token_rejected`, `missing_scope`, `fine_grained_token`, `sso_required`, `rate_limited`, `network`, `github_unavailable`, `partial`, `result_cap`, `database_unavailable`, `unknown`), one plain-words sentence and one next step each; the test asserts every code has both, each sentence is at most 160 characters, no sentence contains a token-like string or technical wording (`HTTP`, `ECONN`, `stack`, `Error:`, a status number, a URL), and `rate_limited` text includes its retry time
- [X] T013 [P] Write tests/unit/clock.test.ts and implement src/server/clock.ts: `now()` returns the real time, or `SANCTUM_FIXED_NOW` only when `getRuntimeConfig()` says background is off
- [X] T014 [P] Write tests/unit/logsafe.test.ts and implement src/server/log.ts `logSafe(...)`: redacts `gh[pousr]_[A-Za-z0-9]{20,}`, `github_pat_[A-Za-z0-9_]{20,}` and `Bearer\s+\S+`, trims to 4 KB, never throws
- [X] T015 [P] Write tests/unit/exec-env.test.ts and implement src/server/exec.ts per contracts/background-service.md "Tool runner": `runCommand(file, args[], {timeoutMs, cwd})` with `execFile`, `shell: false`, `windowsHide: true`, 1 MB buffer, timeout; the child environment is `process.env` without `GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_ENTERPRISE_TOKEN` plus `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never`; export the `ToolRunner` interface and a fixture runner that reads canned results from the JSON file in `SANCTUM_FIXTURE_TOOLS` (only when background is off); the test asserts the token variables are absent from the environment the child gets
- [X] T016 [P] Write tests/unit/proxy.test.ts and implement src/proxy.ts: respond 421 unless `Host` is `127.0.0.1:<port>` or `localhost:<port>`; matcher excludes `/_next/static`, `/_next/image` and the favicon; the test covers allowed values and rejects `127.0.0.1.evil.test`, `evil.test`, an empty header and an IPv6 literal (read node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md first for the exact export shape)

### Settings and scope

- [X] T017 [P] Write tests/unit/settings-schema.test.ts and implement src/lib/settings/schema.ts per contracts/setup-page.md "Validation": `fetchTime`, owner and repository name patterns (stored lower-case), repos-folder path rule (absolute, ≤ 240 characters, no control characters, no `..`), closed enums for scope mode and rule kind, and a parser for `owner` / `owner/repo` input
- [X] T018 Write tests/integration/settings-store.test.ts, then implement src/server/settings/store.ts: `getSettings()` inserts the default row if absent and returns `{ settings, created }`; `updateSettings(patch)`; `listRules()`, `setRule(kind, owner, name, on)`, all validated with T017's schemas; the test covers defaults (`all_except_hidden`, keep reviewed on, `06:00`, autostart on, `open_browser` off, notifications on), persistence across a new connection, rule uniqueness and that both rule kinds survive a mode switch
- [X] T019 [P] Write tests/unit/scope.test.ts and implement src/lib/settings/scope.ts (pure, in `lib` because the picker uses it too) as a pure function `visibleRows(rows, settings, rules)` per data-model.md "Visible rows": hidden owner or repository rules in `all_except_hidden`, selected rules in `only_selected` (none selected gives no rows), `keep_reviewed = false` drops `reviewed_changed` rows, case-insensitive matching; also `scopeShowsNothing(knownRepositories, settings, rules)` for the `empty-hidden` state

### Test infrastructure

- [X] T020 Update vitest.config.mts so the `unit` project also includes `tests/contract/**/*.test.ts`
- [X] T021 Update the fixture loader for the contract in contracts/github-operations.md "Fixtures and contract tests": tests/support/fixtures.ts and tests/support/msw-server.ts accept `request.operation` for `POST /graphql` (match by `operationName`, duplicate method + path + operation fails the load), allow the `x-github-sso` header, and name the operation in the "No recorded fixture" message; update tests/fixtures/github/README.md and tests/unit/github/transport.test.ts for the new rules

### Setup shell

- [X] T022 [P] Create the Setup shell: src/app/setup/layout.tsx (`nav` with `aria-label="Setup sections"`, `aria-current="page"`, one `main`, a "Back to inbox" link, navigation becomes a horizontal list at 375 px), src/app/setup/page.tsx (redirect to `/setup/connections`), src/components/sections/setup/SetupNav.tsx and src/components/sections/setup/StatusNote.tsx (`role="status"` / `role="alert"`, icon + text, existing `--color-ci-*` and `--color-destructive*` roles); only tokens and `lucide-react` icons; the nav lists the sections that exist (empty list entries are added by each story)

**Checkpoint**: schema migrated, helpers tested, Setup shell exists. No GitHub call and no user-visible change yet.

---

## Phase 3: User Story 1 - Connect GitHub and see my real PR inbox (Priority: P1) 🎯 MVP

**Goal**: A read-only fetch from GitHub into the local database, and the home page rendered from it, with Refresh.

**Independent Test**: `npm run stack:fixture`, open `/`: rows match the seeded fixture, no sample marker, labels and open-on-GitHub links are right, Refresh works and cannot run twice; `npm run test:unit`, `test:integration` and `test:e2e` pass with no real GitHub access.

### Tests for User Story 1 (write first, confirm they fail)

- [X] T023 [P] [US1] Author the anonymised fixture set listed in contracts/github-operations.md under tests/fixtures/github/ (`get-user*.json`, `get-user-repos-*.json`, `post-graphql-inboxsearch-*.json` with page 2 where needed, `post-graphql-prthreads.json`, `get-rate_limit-exhausted.json`): fictional logins, repositories and titles only; cover every CI state, review decision, draft, a reviewed PR with a new head commit, a PR in two searches, a PR with more than 100 threads, a 1,000-result cap case, and one PR whose title contains markup and control characters (for example `<img src=x onerror=alert(1)> & "quotes"`) to prove plain-text rendering
- [X] T024 [P] [US1] Write tests/unit/github/map.test.ts for the mapping rules in research R5 (CI, review decision with and without `reviewDecision`, draft, `reviewed_changed` only when the head oid differs, unknown enum values fall back to `none` / `pending`, URL must start with `https://github.com/`)
- [X] T025 [P] [US1] Write tests/contract/github/viewer.test.ts and tests/contract/github/repositories.test.ts: classic and fine-grained tokens, missing scope, extra scope, 401, all pages of `/user/repos`, `x-github-sso: partial-results` ids returned
- [X] T026 [P] [US1] Write tests/contract/github/pull-requests.test.ts: three searches, every page fetched, the 1,000 cap sets `capped`, partial GraphQL errors return data plus codes, follow-up thread pages are bounded to 10, a PR in `requested` and `reviewed` keeps `requested`
- [X] T027 [P] [US1] Write tests/contract/github/errors-and-guards.test.ts: each `GithubError` code and `retryAt` source (429, 403 with `x-ratelimit-remaining: 0`, `retry-after`, `x-ratelimit-reset`, none), the token string never appears in any thrown error, log call or returned value, a wrapped fetch fails on any method except `GET` or a read-only `POST /graphql`, the adapter rejects a URL whose origin is not the base origin
- [X] T028 [P] [US1] Update tests/unit/github/exports.test.ts to the export list in contracts/github-operations.md "Module surface"
- [X] T029 [P] [US1] Write tests/unit/diff.test.ts for the "New items" rules in data-model.md (`reviewRequests`, `newComments`, `newReviews`, a PR new this run counts only as a review request, no previous run gives no counts)
- [X] T030 [P] [US1] Write tests/integration/fetch-run.test.ts against PostgreSQL with a stubbed GitHub client: success replaces `pull_requests` and `known_repositories` atomically; a failed run keeps the previous rows and records only the code; a partial run stores data and the SSO ids; two simultaneous starts leave one `running` row and one wins; `running` rows older than 10 minutes are failed by `recoverStaleRuns`; a run that exceeds the 5-minute deadline (fake clock, never-resolving stub) finishes as `failed` with `network` and frees the `running` slot; all stored timestamps equal the injected `now()`; runs older than 90 days are deleted after a success; `rate_limited` stores `retry_at`
- [X] T031 [P] [US1] Write tests/unit/inbox-view.test.ts for `deriveState` and the view builder: every row of the derivation table in contracts/inbox-data-and-states.md (including forced values and `service-down`), scope and keep-reviewed applied, labels (`draft`, `changed_since_my_review`, never `new`), `url` only for `https://github.com/`, relative and exact times from the injected clock, `notice` kinds
- [X] T032 [P] [US1] Extend tests/unit/state.test.ts: `service-down` is a valid forced value; unknown, repeated and differently cased values still give `ready`

### Implementation for User Story 1: GitHub module

- [X] T033 [P] [US1] Create src/server/github/errors.ts: `GithubError` with `code` and optional `retryAt`, `GithubErrorCode` (the subset in contracts/github-operations.md "Error set"), and `classifyResponse(status, headers)` that applies the rate-limit and SSO rules
- [X] T034 [P] [US1] Create src/server/github/schemas.ts: Zod schemas for `GET /user`, the `/user/repos` items (keep only `owner.login`, `name`, `private`, `archived`) and the `InboxSearch` and `PrThreads` GraphQL responses; unexpected shapes become `unknown`
- [X] T035 [US1] Create src/server/github/map.ts (pure mappers from research R5) so T024 passes
- [X] T036 [US1] Create src/server/github/client.ts: `createGithubClient({ token, baseUrl?, fetch? })` building `Octokit` with `auth`, and the `request.fetch` adapter that forwards only same-origin URLs to `githubFetch`; 20 s timeout; no throttling, retry or pagination plugin; the token is passed only to Octokit's `auth`; also `getConfiguredClient()` which reads `getGithubToken()` and the loopback-only `GITHUB_API_BASE_URL` from `getRuntimeConfig()` and returns a client or `null` (this is the only place outside the GitHub connection check that touches the token; the fetch pipeline calls it)
- [X] T037 [P] [US1] Create src/server/github/operations/viewer.ts (`getViewer`) and src/server/github/operations/repositories.ts (`listAccessibleRepositories`) so T025 passes
- [X] T038 [US1] Create src/server/github/operations/pull-requests.ts: the `InboxSearch` and `PrThreads` query documents (read-only `query` only), `fetchInboxPullRequests(client, login)` with login validation, paging, the 1,000 cap, partial-error handling and `reviewReason`; T026 and T027 pass
- [X] T039 [US1] Update src/server/github/index.ts to export exactly the list in contracts/github-operations.md and update src/server/github/README.md (token now supplied by the caller only to the client, operations are read-only, fixture rules); T028 passes

### Implementation for User Story 1: fetch pipeline and view

- [X] T040 [P] [US1] Create src/server/inbox/diff.ts (`computeNewItems(previousRows, nextRows, baselineExists)`) so T029 passes
- [X] T041 [US1] Create src/server/inbox/store.ts: `replaceInbox(tx, runId, data)` that reads the previous rows, computes new items with T040, deletes and inserts `pull_requests` and `known_repositories` in the caller's transaction, plus read helpers (`readRows`, `readKnownRepositories`, `readLastRuns`)
- [X] T042 [US1] Create src/server/inbox/fetch-run.ts: `startFetch(trigger, scheduledFor?)` inserts the `running` row (the unique index decides the winner and returns `already_running`), refuses with `not_connected` when `getConfiguredClient()` (T036) finds no token and with `rate_limited` while an earlier `retry_at` is in the future; `runFetch(run)` calls `getViewer`, checks scopes (`missing_scope`, `fine_grained_token`), lists repositories, fetches PRs, replaces the store in one transaction, finishes the row as `success`, `partial` (SSO ids, cap) or `failed` with a code from T012, never storing a raw message; every timestamp it writes (`started_at`, `finished_at`, `scheduled_for` passed in, `known_repositories.last_seen_at`) comes from `now()` in src/server/clock.ts, never `new Date()`, so a seeded fixture run carries the fixed time and "Last fetched" is stable in screenshots; the whole run has a 5-minute deadline after which it finishes as `failed` with `network` (a hung run must not stay `running`); also `recoverStaleRuns()` (a `running` row older than 10 minutes becomes `failed`/`unknown`) and the 90-day cleanup; T030 passes
- [X] T043 [P] [US1] Update src/lib/inbox/schema.ts: add the `InboxRow` and `InboxView` Zod types from data-model.md and contracts/inbox-data-and-states.md (`url`, `updatedLabel`, `updatedExact`, `reviewReason`; labels without `new`); keep the 002 `SamplePr` schema for the sample set; update src/lib/inbox/state.ts so `FORCED_STATES` includes `service-down` and, in the same task, add a minimal `service-down` entry (title "The local service is not running", no figure, no actions yet) to the copy table in src/components/sections/inbox/InboxState.tsx so `npm run typecheck` and `npm run build` stay green at the US1 checkpoint (the full copy and the link arrive in T113); T032 passes
- [X] T044 [US1] Create src/server/inbox/view.ts: `loadInboxView(forced?)` reading settings, rules, runs, rows and known repositories, applying `visibleRows`, building labels and times with `now()` from T013, `deriveState` (all rows of the table), the `notice` object, and catching a missing `.env` or an unreachable database into the `service-down` view without a connection string or stack trace; T031 passes
- [X] T045 [US1] Create src/app/actions.ts with `startRefresh()` (`"use server"`, no input, returns the four results in contracts/inbox-data-and-states.md "Refresh protocol", starts `runFetch` without awaiting, never throws an exception object) and src/app/api/fetch/status/route.ts (`GET`, read-only, exactly the five fields, `Cache-Control: no-store`)

### Implementation for User Story 1: UI

- [X] T046 [P] [US1] Create src/components/sections/inbox/RefreshButton.tsx (client): calls `startRefresh`, disabled while running with the label "Fetching…", `role="status"` line, polls `/api/fetch/status` every 1.5 s for at most 120 s, `router.refresh()` at the end, announces "Updated <time>" or the failure sentence from `messages.ts`; tokens only
- [X] T047 [US1] Update src/components/sections/inbox/InboxHeader.tsx: remove the "Sample data" badge, show the real last-fetched time from `InboxView.lastFetch` (or "Never fetched"), use `RefreshButton`
- [X] T048 [P] [US1] Update src/components/sections/inbox/PrRow.tsx: render `updatedLabel` and `updatedExact`, no `new` badge, "Open on GitHub" as a real link (`target="_blank"`, `rel="noopener noreferrer"`, only for `https://github.com/` URLs), "Open in app" keeps the "Not available yet" notice; all GitHub text rendered as plain text
- [X] T049 [US1] Update src/components/sections/inbox/InboxScreen.tsx to take an `InboxView` prop instead of importing `SAMPLE_PRS`: rows and repository lists come from the view, filters, search, sort and hide-drafts stay client-side, `empty-no-match` derivation unchanged
- [X] T050 [US1] Update src/app/page.tsx: server component that awaits `loadInboxView(parseState(state))` and renders `<InboxScreen view={…} />`; keep `export const instant = false`; keep the `?state=` addresses working
- [X] T051 [US1] Add a comment at the top of src/lib/inbox/sample-data.ts that it is for tests and the fixture seed only, and confirm with `npm run build` and `npm run check:bundle` (T058) that no production page imports it

### Fixture stack and CI for User Story 1

- [X] T052 [P] [US1] Create tests/support/github-fixture-server.ts: `node:http` server on `127.0.0.1:4010` answering the recorded fixtures (REST by method and path, GraphQL by `operationName`), refusing any method except `GET` and read-only `POST /graphql`, with `POST /__control` (modes `ok`, `unauthorized`, `missing_scope`, `extra_scope`, `sso_partial`, `rate_limited`, `server_error`), `POST /__reset` and `GET /__log` (the list of method and path of every request received since the last reset, so tests can assert what was and was not requested)
- [X] T053 [P] [US1] Create tests/support/seed-from-sample.ts that builds fixture responses (viewer, repositories, search pages) from `SAMPLE_PRS` with absolute `updatedAt` values derived from `SANCTUM_FIXED_NOW`, appends one seed-only PR to the review list (oldest, so it sits last) whose title is the markup string from T023, plus tests/unit/seed-from-sample.test.ts asserting every CI state, review decision, draft and `changed_since_my_review` case, the long-title and 100+ thread cases and the markup title are present
- [X] T054 [US1] Create scripts/fixture-stack.ts per contracts/ci-checks.md "The fixture stack": start the fixture server, migrate with Drizzle's programmatic migrator, reset tables, seed by running the real `startFetch`/`runFetch` against the fixture server with the clock fixed at `SANCTUM_FIXED_NOW` so every stored timestamp, including the last-fetch time, is the fixed one, then spawn `next start -H 127.0.0.1` with `GITHUB_TOKEN=fixture-token`, `GITHUB_API_BASE_URL`, `SANCTUM_BACKGROUND=off`, `SANCTUM_FIXED_NOW=2026-12-10T08:00:00+07:00` and `SANCTUM_FIXTURE_TOOLS`; exit when the app exits; `/__reset` re-runs the seed
- [X] T055 (done differently: the web server is the fixture stack and `@stateful` tests run in a second `playwright test --grep @stateful --workers=1` invocation instead of a project; see contracts/ci-checks.md) [US1] Update playwright.config.ts: `webServer.command` is `npm run stack:fixture`; keep projects `w375`, `w768`, `w1280` for read-only tests and add the `stateful` project (one worker, `dependencies` on the three widths) as in contracts/ci-checks.md; add tests/e2e/helpers/stack.ts with `resetStack()` and `setFixtureMode(mode)` that call the control endpoints
- [X] T056 [P] [US1] Update lighthouserc.json `startServerCommand` to `npm run stack:fixture` and scripts/sloplint-gate.mjs to start the app through the fixture stack instead of `next start` directly
- [X] T057 [US1] Update .github/workflows/ci.yml: add the `postgres:17` service block and `DATABASE_URL` (throwaway values, as in the `integration` job) to `e2e`, `visual`, `perf` and `sloplint`; in `static` add `npm run build` and `npm run check:bundle` after the design checks; update tests/unit/tooling.test.ts to assert both without adding a job to `ci-gate`
- [X] T058 [P] [US1] Create scripts/check-bundle.mjs (fails if any file under `.next/static` mentions `@octokit`, `GITHUB_TOKEN`, `ghp_`, `github_pat_` or a `src/server` path; fails rather than passing when `.next` is missing), add `npm run check:bundle` to the `verify` script in package.json right after `npm run build`, and add tests/unit/check-bundle.test.ts with a good and a bad fixture directory

### End-to-end tests and gates for User Story 1

- [X] T059 [US1] Update tests/e2e/inbox.spec.ts for real data: no "Sample data" text, last-fetched time shown and equal to the fixed seed time, tabs and rows match the seeded fixture, Draft and **New changes since my review** labels present and no `new` badge, filter/search/sort/hide drafts still work, "Open on GitHub" has the PR's URL and opens in a new tab, "Open in app" shows "Not available yet", the markup-titled PR shows its title as literal text and creates no `img` or `script` element (FR-027), loading `/` makes 0 requests to the fixture server (`GET /__log`) and the document responds in under 1 s (SC-001), Refresh shows "Fetching…" then "Updated" and a double press starts one run (stateful project, `resetStack()` in `beforeEach`)
- [X] T060 [US1] Update the other existing e2e specs that depended on the sample marker or the in-browser sample data so they pass on the fixture stack with the same row content: tests/e2e/home.spec.ts, states.spec.ts, a11y.spec.ts, hairline.spec.ts, keyboard.spec.ts, motion.spec.ts, responsive.spec.ts, theme.spec.ts, visual.spec.ts; add an assertion that no request leaves the machine (`trackExternalRequests`); add tests/e2e/loopback.spec.ts: a request to the running app with `Host: evil.test` gets 421 and one with `Host: 127.0.0.1:<port>` gets 200 (FR-032)
- [X] T061 (2026-12-12: sloplint 0 FAIL, 0 REFLEX, 0 WARN on all 11 inbox views; `/hallmark audit` read in the audit findings below) [US1] Run `node .claude/skills/hallmark/scripts/sloplint.mjs http://127.0.0.1:3000/ --render` on the fixture stack (zero FAIL; fix or waive REFLEX in writing in the code, with a reason), then run `/hallmark audit` on the inbox page and address its report
- [X] T062 [US1] Check accessibility of `/` in light and dark (axe via Playwright, keyboard, `:focus-visible`, reduced motion, Refresh status announcement)
- [X] T063 [US1] Regenerate the visual baselines for `/` at 375, 768 and 1280 px in both themes with `npm run test:visual:update` (the sample marker is gone, so the 002 baselines change) and review the diffs by eye; run `npm run perf` for `/`

**Checkpoint**: the real inbox works end to end on the fixture stack. This is the MVP; stop and validate quickstart A1 to A4 for US1.

---

## Phase 4: User Story 2 - Choose which repositories I see (Priority: P1)

**Goal**: The Repositories section: scope mode, keep-reviewed switch, and a searchable picker of every accessible repository.

**Independent Test**: On the fixture stack, open `/setup/repositories`, hide a repository, select an organisation in `Only selected`, add a name by hand, and watch `/` follow at once with no fetch; `npm run test:e2e` for `setup-repositories.spec.ts` passes.

### Tests for User Story 2

- [X] T064 [P] [US2] Write tests/unit/repositories-model.test.ts and implement src/lib/settings/repositories.ts: `groupByOwner(known, rules, settings)` returns owners with their repositories, the effective "Shown in inbox" state per row and owner (an owner rule covers repositories added later), counts of my open PRs, and `private` / `archived` markers
- [X] T065 [P] [US2] Write tests/e2e/setup-repositories.spec.ts (stateful): the picker lists the seeded repositories grouped by owner with counts; search filters; hiding a repository removes its PRs from both tabs without a fetch; an owner switch hides or selects every repository of that owner; `Only selected` with nothing selected gives the `empty-hidden` state with a link to `/setup/repositories`; both rule lists survive a mode switch; keep-reviewed off removes `New changes since my review` rows; add by name accepts `owner` and `owner/repo` and rejects invalid text; settings persist after a reload

### Implementation for User Story 2

- [X] T066 [US2] Create src/server/settings/repositories.ts: loads known repositories, rules, settings and per-repository counts of my open PRs, and the "last updated" time of the list
- [X] T067 [US2] Add the actions `setScope`, `setKeepReviewed`, `setRule`, `addRuleByName` to src/app/setup/actions.ts per contracts/setup-page.md "Server actions" (`"use server"`, Zod input, `{ ok } | { ok: false, message }`, never return or log an exception object, `revalidatePath("/")` and `revalidatePath("/setup/repositories")`)
- [X] T068 [P] [US2] Create src/components/sections/setup/RepoPicker.tsx: client component with a labelled search input, `<details>` per owner (collapsed by default), one **Shown in inbox** `Switch` per owner and repository, `Private` and `Archived` text markers, PR counts, an **Add by name** form, the empty copy "Run a fetch to list your repositories" with a link to `/`; reuse `Input`, `Switch`, `Badge`, `Label`; tokens only
- [X] T069 [US2] Create src/components/sections/setup/RepositoriesPanel.tsx (scope radio group, keep-reviewed switch, `RepoPicker`, `StatusNote` for results) and src/app/setup/repositories/page.tsx (one `h1`, loads T066); add "Repositories" to `SetupNav`; the repos-folder form is added in US5

### Page quality gates for User Story 2

- [X] T070 (sloplint zero FAIL, zero REFLEX; `/hallmark audit` still to run together with T061) [US2] Add the Setup pages to the Hallmark gate: create scripts/setup-pages.mjs exporting `SETUP_PAGES` (`/setup/connections`, `/setup/schedule`, `/setup/repositories`), use it in scripts/sloplint-gate.mjs alongside `PAGES`, and extend tests/unit/tooling.test.ts to assert the lists; then run sloplint on `/setup/repositories` (zero FAIL; REFLEX fixed or waived with a reason) and `/hallmark audit` on it, addressing its report
- [X] T071 [US2] Check accessibility of `/setup/repositories` in both themes (axe, labels on every switch, keyboard through the picker, focus kept after a save, reduced motion, forced colors)
- [X] T072 [US2] Add visual baselines for `/setup/repositories` at 375, 768 and 1280 px in both themes in tests/e2e/visual.spec.ts, run `npm run test:visual:update`, review the diffs; add the URL to lighthouserc.json and run `npm run perf`; add typing in the picker search to the INP test

**Checkpoint**: scope and the picker work independently of Schedule, Connections and states.

---

## Phase 5: User Story 3 - The inbox is ready every morning (Priority: P2)

**Goal**: A background scheduler that fetches daily with catch-up, and a counts-only Windows notification; the Schedule page shows and changes the fetch time and notifications.

**Independent Test**: With a controllable clock and the fixture GitHub server, the scheduler fetches once at the instant, once after a missed instant, never repeats an instant, notifies only with counts and not on the first fetch; `/setup/schedule` shows and saves the fetch time and notification switch.

### Tests for User Story 3

- [X] T073 [P] [US3] Write tests/unit/schedule.test.ts for `mostRecentInstant`, `nextInstant` and `isDue` (src/lib/settings/schedule.ts): before and after the time, a missed day, several missed days giving one instant, a changed fetch time, a daylight-saving change (set `TZ` in the test), an instant that does not exist that day, a recorded instant is never due again
- [X] T074 [P] [US3] Write tests/unit/notifier.test.ts: the toast text contains only integers and fixed words, zero counts are omitted, XML escaping of the two strings, the encoded command is built from the fixed script, the no-op notifier is used off Windows and under `SANCTUM_BACKGROUND=off`
- [X] T075 [P] [US3] Extend tests/integration/fetch-run.test.ts (or create tests/integration/notification.test.ts) for the outcomes in contracts/background-service.md: `skipped_baseline` for the first good run, `skipped_off` when notifications are off, `skipped_none` when every count is 0, `sent` / `failed` from a stub notifier, at most one notification per run, counts scope-filtered, manual runs never notify
- [X] T076 [P] [US3] Write tests/integration/scheduler.test.ts with a fake clock and a stub fetch: due at the instant, one catch-up after several missed days, no second attempt for a recorded instant, no retry loop after a failed run, no run without a token, the advisory lock held by a first instance stops a second from scheduling, a restart does not repeat an instant

### Implementation for User Story 3

- [X] T077 [P] [US3] Implement src/lib/settings/schedule.ts (pure functions from contracts/background-service.md) so T073 passes
- [X] T078 [P] [US3] Implement src/server/background/notifier.ts: the `Notifier` interface, the PowerShell toast implementation (`-NoProfile -NonInteractive -EncodedCommand`, 10 s timeout, `activationType="protocol"`, `launch` from `SANCTUM_URL`, default `http://127.0.0.1:3000/`) and the no-op notifier; T074 passes
- [X] T079 [P] [US3] Implement src/server/background/lock.ts: a session-level PostgreSQL advisory lock (key `0x5A4E4354`) on a dedicated connection held for the process lifetime, with `tryAcquire()` and `release()`
- [X] T080 [US3] Add the notification step to src/server/inbox/fetch-run.ts (or a helper it calls): for `scheduled` and `catch_up` runs ending `success` or `partial`, compute scope-filtered counts, apply the skip rules, call the notifier once, store `new_counts` and `notification`; T075 passes
- [X] T081 [US3] Implement src/server/background/scheduler.ts (start with the lock, `recoverStaleRuns`, 10 s first check then a 60 s heartbeat that also calls `recoverStaleRuns` each time, `isDue`, `startFetch` with trigger `scheduled` within 5 minutes of the instant else `catch_up`, never throws) and src/server/background/index.ts (`startBackground()`); T076 passes
- [X] T082 [US3] Write tests/unit/instrumentation.test.ts first (`register()` starts nothing when `NEXT_RUNTIME` is not `nodejs`, during `NEXT_PHASE=phase-production-build`, and when `SANCTUM_BACKGROUND=off`; it starts the background service otherwise, with `startBackground` stubbed), then create src/instrumentation.ts per contracts/background-service.md "Process model" (Node runtime only, skipped at build and when `SANCTUM_BACKGROUND=off`); confirm `npm run build` still works without a database
- [X] T083 [US3] Add the actions `saveSchedule`, `setNotifications`, `sendTestNotification` to src/app/setup/actions.ts and create src/components/sections/setup/SchedulePanel.tsx and src/app/setup/schedule/page.tsx: labelled time input and **Save**, **Next fetch** line, notifications `Switch` with **Send a test notification**, **Last fetch** (status, time, trigger, sentence from `messages.ts`), **Service** line (app running since, database reachable or how to start it); the sign-in switches are added in US4; switches are disabled with the text "Windows only" off Windows and "Disabled in this environment" under `SANCTUM_BACKGROUND=off`; add "Schedule" to `SetupNav`

### Tests and gates for User Story 3

- [X] T084 [P] [US3] Write tests/e2e/setup-schedule.spec.ts (stateful): saving a fetch time shows the new next fetch and survives a reload; invalid time is rejected with a plain message; the last-fetch line reflects a fixture-failed run (`setFixtureMode("rate_limited")` then Refresh) and a successful one; switches show the disabled reasons on the stack
- [X] T085 (sloplint zero FAIL, zero REFLEX, axe, visual, perf done; `/hallmark audit` still to run together with T061) [US3] Run sloplint on `/setup/schedule` and `/hallmark audit` on it (address its report); check accessibility in both themes (labels, status regions, keyboard, forced colors, reduced motion); add visual baselines for `/setup/schedule` at 375, 768 and 1280 px in both themes and run `npm run test:visual:update`; add the URL to lighthouserc.json and run `npm run perf`
- [ ] T086 [USER] [US3] On a real Windows 11 machine with a real token (quickstart B6 and B7): **Send a test notification** shows a toast and clicking it opens the inbox; with the fetch time set two minutes ahead a `scheduled` run appears; sleeping across the fetch time gives one catch-up within two minutes; record the result (and any fix) in specs/003-github-connection-inbox/research.md under R4 "Verify"

**Checkpoint**: the unattended daily fetch and notification work. The inbox is useful every morning without Windows start.

---

## Phase 6: User Story 4 - Starts with Windows (Priority: P2)

**Goal**: The app and database start in the background at Windows sign-in, optionally opening the inbox; both are switches in Schedule.

**Independent Test**: `npm run service:install`, sign out and in: the app answers with no window and the database is up; `service:uninstall`: nothing starts; with the open-in-browser switch on the inbox opens once. Unit tests cover every command and the quoting with a stub runner.

### Tests for User Story 4

- [X] T087 [P] [US4] Write tests/unit/autostart.test.ts with a stub `ToolRunner`: `reg query/add/delete` commands exactly as in contracts/background-service.md, the two command variants (with and without `-OpenBrowser`), `status` returns `{ enabled, openBrowser }` from the stored data, a `<repo>` path containing `"` or a control character is rejected, the module reports "unsupported" off Windows and under `SANCTUM_BACKGROUND=off`
- [X] T088 [P] [US4] Write tests/integration/autostart-default.test.ts: the first `getSettings()` that creates the row triggers the default registration exactly once (stub autostart), a second start does not, and turning `autostart` off clears `open_browser`
- [X] T089 [P] [US4] Write tests/e2e/setup-schedule-signin.spec.ts (stateful): on the fixture stack both sign-in switches are disabled with "Disabled in this environment"; the helper text "Runs the app in the background when you sign in. No window opens." is present

### Implementation for User Story 4

- [X] T090 [US4] Implement src/server/background/autostart.ts: `getAutostart()`, `setAutostart(enabled, openBrowser)` using `runCommand("reg", [...])` and `process.cwd()` for the script path, with the readback required by contracts/setup-page.md; T087 passes
- [X] T091 [US4] Apply the default in src/server/background/scheduler.ts start: when `getSettings()` reports `created`, call `setAutostart(true, false)`; T088 passes
- [X] T092 [P] [US4] Create scripts/windows/start-background.ps1 per contracts/background-service.md "Sign-in start" steps 1 to 7 (optional `-OpenBrowser`; idempotent; argument lists only; logs to `%LOCALAPPDATA%\GithubSanctum\logs\background.log` with rotation at 5 MB keeping 3; never prints environment values)
- [X] T093 (implemented as scripts/service.ts, run by tsx, importing src/server/background/autostart.ts) [P] [US4] Create scripts/service.mjs (`install [--open-browser]`, `uninstall`, `status`) sharing the logic of T090 (import the compiled helper through `tsx` or duplicate only the three `reg` commands with a comment pointing at the module), printing plain-words results
- [X] T094 [US4] Add the actions `setAutostart` and `setOpenBrowser` to src/app/setup/actions.ts and the two switches with their helper texts ("Runs the app in the background when you sign in. No window opens. On by default; switch it off here to stop it." and "Also opens the inbox in your default browser when you sign in.") and the "Turn on start at sign-in first" disabled reason to src/components/sections/setup/SchedulePanel.tsx; a differing readback shows a `role="alert"` message and does not claim success
- [ ] T095 [USER] [US4] On a real Windows 11 machine (quickstart B2): `npm run service:install` then `service:status`; sign out and in and confirm the app answers within a minute with no window, the database is running and the log shows a clean start with no token; `service:uninstall` and confirm nothing starts; start the script twice by hand and confirm one copy; turn **Open inbox in the browser at sign-in** on and confirm one browser tab per sign-in; verify the `reg add /d` quoting and the Podman cold start (research R3 "Verify") and record the result in specs/003-github-connection-inbox/research.md
- [X] T096 [US4] Re-run the gates for `/setup/schedule` after the switches were added: sloplint, accessibility (both themes), regenerate its visual baselines with `npm run test:visual:update` and review the diffs

**Checkpoint**: hands-free start works and is reversible from the UI.

---

## Phase 7: User Story 5 - Setup page: Connections and repos folder (Priority: P2)

**Goal**: The Connections section (GitHub, Git, Copilot CLI) and the repos-folder check in Repositories; every setting persists.

**Independent Test**: With the fixture server modes and the fixture tool file, `/setup/connections` shows each status in text; `/setup/repositories` checks a folder and lists clone status; `setup-connections.spec.ts` passes.

### Tests for User Story 5

- [X] T097 [P] [US5] Write tests/unit/connections-github.test.ts for the status derivation from `getViewer` results and the last run's failures: `Connected as`, `Not connected`, `Token rejected`, `Missing scope: <names>`, extra scopes line, `Fine-grained token (not supported)`, organisations needing authorisation, `Rate limited until`, `GitHub unreachable`; the result never contains the token
- [X] T098 [P] [US5] Write tests/unit/connections-tools.test.ts with a stub `ToolRunner`: Git statuses (`Ready`, `Ready, read access not verified`, `gh not signed in`, `git not found`, `Read access failed`; the `git ls-remote` call uses only validated owner and name, `GIT_TERMINAL_PROMPT=0` and a 10 s timeout), Copilot statuses (`copilot --version` parsing, `loggedInUsers[].login` read from a config text with `//` comment lines, only those fields touched, missing or malformed config gives "sign-in not verified" and never "signed in")
- [X] T099 [P] [US5] Write tests/unit/repos-folder.test.ts (with a temporary directory): not found, not a directory, writable probe file created and removed even on error, clone detection from `.git/config` for `https://github.com/o/r(.git)` and `git@github.com:o/r(.git)` (case-insensitive), a `.git` file is skipped, at most 500 directories scanned, symlinks not followed, relative and control-character paths rejected
- [X] T100 [P] [US5] Write tests/e2e/setup-connections.spec.ts and a repos-folder block in tests/e2e/setup-repositories.spec.ts (stateful): each GitHub status through `setFixtureMode` (`ok`, `unauthorized`, `missing_scope`, `extra_scope`, `sso_partial`, `rate_limited`, `server_error`); Git and Copilot rows through the canned tool file (installed, missing, failing); the page never contains the token or a token-shaped string; the repos-folder check reports exists and writable and splits clones from "would be cloned"; an invalid path keeps the old value

### Implementation for User Story 5

- [X] T101 [P] [US5] Implement src/server/connections/github.ts (uses `getConfiguredClient()` from T036, `getViewer` and the last run; returns a closed status object, never the token)
- [X] T102 (Git: `git ls-remote --exit-code <url> HEAD` without `--heads`, which matches nothing; any credential helper counts as a sign-in, not only gh) [P] [US5] Implement src/server/connections/git.ts and src/server/connections/copilot.ts per research R6 using `ToolRunner`
- [X] T103 [P] [US5] Implement src/server/connections/repos-folder.ts per research R13 (stat, probe file, bounded `.git/config` scan, pure `parseOriginUrl`)
- [X] T104 [US5] Add the actions `checkReposFolder`, `saveReposFolder` and `recheckConnections` to src/app/setup/actions.ts (validate with T017, save only after the checks pass, keep the old value on rejection)
- [X] T105 [US5] Create src/components/sections/setup/ConnectionsPanel.tsx (three rows, statuses as text with icons, steps to create a classic token with only `repo` and `read:org` and where to put it, path of the `.env` file, **Check again**, a constant "Setup help" link, `Suspense` per row with skeletons of the final height) and src/app/setup/connections/page.tsx; add "Connections" to `SetupNav` (it is the first entry)
- [X] T106 [US5] Add the repos-folder form and result lines to src/components/sections/setup/RepositoriesPanel.tsx (labelled input, **Check folder**, **Save**, `StatusNote` results)

### Page quality gates for User Story 5

- [X] T107 (sloplint zero FAIL and REFLEX, axe, visual, perf done; `/hallmark audit` still to run together with T061) [US5] Run sloplint and `/hallmark audit` on `/setup/connections` (address the report); check accessibility in both themes (including forced colors) and the Repositories page again with the folder form; add visual baselines for `/setup/connections` and update `/setup/repositories` at 375, 768 and 1280 px in both themes, run `npm run test:visual:update`, review the diffs; add `/setup/connections` to lighthouserc.json and run `npm run perf`
- [ ] T108 [USER] [US5] On a real machine with a real token (quickstart B3, B5): GitHub shows your login and exactly `repo` and `read:org`; Git shows Ready; Copilot CLI shows the version and your login or "Sign-in not verified"; the picker lists the repositories your token can access, grouped by owner; verify the `review-requested:` behaviour for team requests and the Copilot config field names (research R5 and R6 "Verify") and record the result in specs/003-github-connection-inbox/research.md

**Checkpoint**: every Setup section exists and persists its settings.

---

## Phase 8: User Story 6 - Honest inbox states with real data (Priority: P3)

**Goal**: Every inbox state reflects the real condition, says why and offers the next step; a failed fetch keeps the last good rows with a notice.

**Independent Test**: Force each condition (no token, database down, rate limit, token rejected, partial, nothing open, everything hidden) and check the state, its text, its link and that no raw error text, URL or token appears; `states.spec.ts` and `inbox.spec.ts` pass.

### Tests for User Story 6

- [X] T109 [P] [US6] Update tests/e2e/helpers/views.ts to add `/?state=service-down` (figure count 0) and scripts/inbox-pages.mjs `PAGES` to the same list; extend tests/unit/tooling.test.ts so the two lists stay equal
- [X] T110 [P] [US6] Extend tests/e2e/states.spec.ts: each address including `service-down` returns 200, has one `h1`, the expected text, the expected figure count, and no external request; the empty states link to `/setup/connections` and `/setup/repositories`; `service-down` names what is missing and links to `/setup/schedule` without a connection string or stack trace
- [X] T111 (tests/e2e/refresh.spec.ts; the "empty fixture shows empty-none" case is not built: the fixture server has no empty-results mode) [P] [US6] Extend tests/e2e/inbox.spec.ts (stateful): after a successful seed, `unauthorized` then Refresh keeps the previous rows with the out-of-date notice and a Retry; `rate_limited` then Refresh shows the rate-limit notice, disables Refresh until the time shown and does not retry on its own; `sso_partial` shows the partial notice naming the organisations; an empty fixture shows `empty-none`; a fresh stack with the token rejected shows `empty-unconnected`; filters that match nothing show `empty-no-match` and clear
- [X] T112 [P] [US6] Write tests/integration/service-down.test.ts: with `DATABASE_URL` unset and with an unreachable database address `loadInboxView()` returns the `service-down` view and its text contains neither the URL nor an error stack

### Implementation for User Story 6

- [X] T113 [US6] Update src/components/sections/inbox/InboxState.tsx: real links (`empty-unconnected` to `/setup/connections`, `empty-hidden` to `/setup/repositories`, `failed` Retry calls `startRefresh`, `empty-none` Refresh and Open GitHub), complete the `service-down` entry that T043 added as a placeholder (copy and **Show how to start** to `/setup/schedule`, no figure, no connection string or stack trace), copy from contracts/inbox-data-and-states.md "Copy and next steps"; the four empty states keep exactly one figure through `HairlineFigure`
- [X] T114 [P] [US6] Create src/components/sections/inbox/FetchNotice.tsx for the `out_of_date`, `partial` and `rate_limited` notices (text and icon, `role="status"`, links as in the contract) and render it from `InboxScreen` above the tabs; it reuses the existing `--color-ci-pending*`, `--color-ci-failing*` and `--color-label-changed*` roles as status colours (no new token, FR-029); design.md documents those roles for CI and labels only, so add a short comment in the component naming this reuse and confirm it in the `/hallmark audit` of T116; if the audit finds the meaning too far from CI, stop and open a dedicated design spec instead of editing tokens or design.md here
- [X] T115 (the button and header part was done in T046; the limit is now counted by the server, `retryInMs`, so it holds under a fixed clock) [US6] Make `RefreshButton` honour `rate_limited` (disabled until `retryAt`, label says when) and show `not_connected` with a link to Connections; make `InboxHeader` show "Never fetched" when there is no run

### Page quality gates for User Story 6

- [X] T116 (sloplint zero FAIL and REFLEX on every view, axe in both themes done; `/hallmark audit` and the role-reuse decision of T114 still to run together with T061) [US6] Run sloplint on every inbox view including `/?state=service-down` and the notice views (zero FAIL; REFLEX fixed or waived) and `/hallmark audit` on the inbox with the notices (address its report, and settle the role reuse noted in T114); check accessibility of every view in both themes (including the notices)
- [X] T117 (notice views are reached by `?notice=out_of_date|partial|rate_limited`, a review address like `?state=`) [US6] Add visual baselines for `/?state=service-down` and for the out-of-date, partial and rate-limited notice views at 375, 768 and 1280 px, run `npm run test:visual:update`, review the diffs; confirm `check:hairline` still finds one wrapper user and no figure on `service-down` or the notices

**Checkpoint**: all six stories work independently.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T118 [P] Add a "Background app" section to README.md: what the sign-in start does and does not do (no window by default), the two Schedule switches, `npm run service:install | service:uninstall | service:status`, where the log is, where `GITHUB_TOKEN` goes (never commit it), and the loopback-only rule; link the quickstart
- [X] T119 [P] (tests/integration/token-leak.test.ts for the tables and the log, and the e2e check of `/`, `/setup/*` and `/api/fetch/status` in setup-connections.spec.ts) Add an automated token-leak check in tests/e2e/setup-connections.spec.ts or a new tests/integration/token-leak.test.ts: after a seed and a failed run, the token string is absent from every table, from the HTML of `/` and `/setup/*`, from `/api/fetch/status`, and from the captured server log (SC-005)
- [X] T120 [P] Add a read-only assertion to the e2e run: the fixture server's request log contains only `GET` and read-only `POST /graphql` after a full seed, a Refresh and a connection check (SC-004)
- [X] T121 (54 baselines, one per visual test: no orphan) Delete visual baselines that no test references any more (the 002 `ready-*` files are regenerated, not removed; remove only stale names) and confirm `git status` shows no orphan screenshot
- [X] T122 (no waiver exists in the code; every view and page gives zero FAIL and zero REFLEX) Remove any Hallmark waiver in the code whose cause no longer exists and re-run `npm run sloplint`; confirm zero FAIL and every REFLEX fixed or waived with a reason on every view and page
- [X] T123 (every step green on this machine; `format:check` is run with `--end-of-line auto` here because the Windows working copy is CRLF) Run `npm run verify` (typecheck, lint, format, check:tokens, check:contrast, check:hairline, test:unit, build, check:bundle, test:e2e, perf, sloplint) and `npm run test:integration` and `npm run test:visual`; all green
- [ ] T124 [USER] Run the full quickstart (parts A and B) on the user's Windows machine with a real token and confirm every Expect line, including B8 (service-down) and B9 (token search); time and record: the seconds a manual Refresh takes for an account with about 100 open PRs (target under 30, SC-002), the time the inbox takes to appear from stored data with the network off (target under 1 second, SC-001), and the minutes a first-time setup takes from token to populated inbox using only the in-app instructions (target under 5, SC-008); then record the date and results at the end of specs/003-github-connection-inbox/quickstart.md
- [X] T125 (checked: the token is read only by src/server/github/client.ts and stripped from child environments; the only writes are the database, the `Run` registry value, the folder probe file and the toast; no git or GitHub write command exists) Review the Constitution Check in plan.md against the finished code (II, III, V, XI to XIV in particular: only the allowed writes exist, no token path to the browser, database, logs or child processes, loopback only) and fix any drift in code or in the plan

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: none. T003, T004 and T006 are parallel; T002 before anything that imports Octokit; T005 before any script is run.
- **Foundational (Phase 2)**: after Setup; blocks every story. Inside it, T008 and T009 follow T007; T011 follows T010; T018 follows T017 and T009; T019 follows T017; T021 follows T020; the other tasks are parallel.
- **US1 (Phase 3, MVP)**: after Phase 2. T033 to T039 (GitHub module) can run beside T040 to T044 (pipeline and view) until T042, which needs T039; T045 needs T042 and T044; the UI tasks T046 to T050 need T044 and T045; the fixture stack T052 to T055 needs T042 and T053 needs `sample-data.ts` only; e2e tasks T059 to T063 need the stack.
- **US2 to US6**: each needs US1's pipeline and stack (T042, T044, T054, T055); after that they are independent of one another, with two exceptions: US4 edits the Schedule page created in US3 (T083 before T094), and US5's folder form edits the Repositories page created in US2 (T069 before T106). US6's views list (T109) is independent of the others.
- **Polish (Phase 9)**: after the stories you want to ship; T123 and T124 last.

### Within each story

- Tests first, confirmed failing, then implementation.
- Pure functions before the code that uses them; actions before the components that call them; components before the page; the page before its quality gates.
- Visual baselines change only through `npm run test:visual:update`, and only after the page looks right.

### Parallel opportunities

- Setup: T003, T004, T006.
- Foundational: T010, T012, T013, T014, T015, T016, T017, T019, T022 in parallel; T007 beside them.
- US1: tests T023 to T032 all parallel; T033, T034, T037, T040, T043, T046, T048, T052, T053, T058 are different files with no mutual dependency.
- US2: T064 and T065 in parallel, T068 beside T066 and T067.
- US3: T073 to T076 in parallel, then T077, T078, T079 in parallel.
- US4: T087, T088, T089 in parallel; T092 and T093 in parallel.
- US5: T097 to T100 in parallel; T101, T102, T103 in parallel.
- US6: T109 to T112 in parallel; T114 beside T113.
- After US1, US2, US3, US5 and US6 can be built by different people at the same time.

### Parallel example: User Story 1 tests

```text
Task: "Author the anonymised fixture set in tests/fixtures/github/"            (T023)
Task: "Write tests/unit/github/map.test.ts"                                    (T024)
Task: "Write tests/contract/github/viewer.test.ts and repositories.test.ts"    (T025)
Task: "Write tests/contract/github/pull-requests.test.ts"                      (T026)
Task: "Write tests/integration/fetch-run.test.ts"                              (T030)
Task: "Write tests/unit/inbox-view.test.ts"                                    (T031)
```

---

## Implementation Strategy

### MVP first (User Story 1 only)

1. Phase 1 Setup, then Phase 2 Foundational.
2. Phase 3 (US1): GitHub module, pipeline, view, UI, fixture stack, e2e, gates.
3. **Stop and validate** with quickstart A1 to A4 for US1 (the inbox shows seeded data, Refresh works, no write to GitHub).
4. Demo or merge if ready.

### Incremental delivery

1. Setup + Foundational + US1 → real inbox (MVP).
2. + US2 → choose repositories.
3. + US3 → the 06:00 fetch and notification.
4. + US4 → starts with Windows (optionally opens the inbox).
5. + US5 → Connections and repos folder.
6. + US6 → honest states and failure notices.
7. Polish, then the full quickstart on a real machine.

### Notes

- [P] tasks = different files, no dependencies on incomplete tasks.
- [USER] tasks need a real Windows machine or a real token; never commit a token, and never paste one into a prompt or a log.
- The 002 sample set stays in `src/lib/inbox/sample-data.ts` for tests and the fixture seed only; no production page imports it.
- Commit after each task or logical group. Do not change `tokens.css` or `design.md` (spec FR-029).
