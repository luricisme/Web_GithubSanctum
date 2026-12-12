---

description: "Task list for Feature 001: Project Scaffold and Quality Pipeline"
---

# Tasks: Project Scaffold and Quality Pipeline

**Input**: Design documents from `/specs/001-project-scaffold/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (commands, ci-checks,
github-transport), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and the page ends with
the Hallmark sloplint, accessibility and visual-regression tasks (see "Page quality gates" in
User Story 4, where that tooling is built).

**Organization**: Tasks are grouped by user story. Phases follow priority: the three P1 stories
(US1, US2, US4) first, then US3 (P2). Within a story, write the tests first and confirm they fail
before implementing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1, US2, US3, US4)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Working local toolchain and an empty Next.js project that builds.

- [X] T001 Verify the local prerequisites from research.md sections 5a and 10: switch to Node 22 (`nvm install 22 && nvm use 22`, matching `.nvmrc`), run `podman machine start`, install a compose provider (`uv tool install podman-compose`), and confirm `podman compose version` works; record the outcome (and whether `127.0.0.1:5432` published from the WSL machine is reachable from Windows, checked in T019) under "Not yet verified" in specs/001-project-scaffold/research.md
- [X] T002 Scaffold the Next.js App Router project (TypeScript, `src/` directory, Tailwind CSS v4, ESLint, App Router, import alias `@/*`, npm) with `create-next-app` into a temporary folder and move the result to the repository root without overwriting the existing `.gitignore`, `README.md`, `.nvmrc`, `.claude/`, `.github/`, `.specify/`, `docs/` or `specs/`; do not run `shadcn init` (plan, Constitution Check II); delete the sample assets in `public/` and the sample markup in src/app/page.tsx
- [X] T003 Pin the runtime in package.json (`"engines": { "node": ">=22 <23" }`) and create .npmrc with `engine-strict=true`, so `npm install` fails early on another Node major (FR-003); confirm `package-lock.json` is the only lockfile
- [X] T004 [P] Set `"strict": true` (and keep Next.js defaults) in tsconfig.json and add the `typecheck` script (`tsc --noEmit`) to package.json
- [X] T005 [P] Configure Prettier in .prettierrc.json and .prettierignore (ignore `.next/`, `drizzle/meta/`, `tests/e2e/*-snapshots/`, `.claude/skills/`, `.specify/`) and add the `format:check` script (`prettier --check .`) to package.json
- [X] T006 [P] Configure ESLint flat config in eslint.config.mjs with the Next.js preset plus a `no-restricted-imports` rule that forbids importing `@/server/*` from any file under `src/app/` except `route.ts` route handlers (keeps the page independent of the database, FR-008a, and keeps the GitHub module server-only per contracts/github-transport.md); add the `lint` script to package.json

**Checkpoint**: `npm run build`, `npm run typecheck`, `npm run lint` and `npm run format:check` pass on the empty project.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Test runners every story needs. No story work starts before this phase is done.

- [X] T007 Create vitest.config.ts with two projects: `unit` (`tests/unit/**/*.test.ts`, no external services) and `integration` (`tests/integration/**/*.test.ts`, global setup in `tests/integration/global-setup.ts`); add the scripts `test:unit` (`vitest run --project unit`) and `test:integration` (`vitest run --project integration`) to package.json
- [X] T008 Create playwright.config.ts: `webServer` runs `npm run start` on the production build (base URL `http://127.0.0.1:3000`), three projects at viewport widths 375, 768 and 1280 running the same specs, `snapshotPathTemplate` with no platform segment (one baseline per width), animations disabled, no GitHub credentials in `env`; add the scripts `test:e2e` (all specs except `tests/e2e/visual.spec.ts`) and `test:visual` (only that spec) to package.json; install the Playwright Chromium

**Checkpoint**: `npm run test:unit` and `npm run test:e2e` run (with zero or placeholder tests) without configuration errors.

---

## Phase 3: User Story 1 - Run the app locally from a fresh checkout (Priority: P1) 🎯 MVP

**Goal**: The app builds and serves exactly one neutral placeholder page, with no database and no secrets.

**Independent Test**: On a clean checkout with Node 22, `npm ci && npm run build && npm start`, open `/` (placeholder) and `/about` (404). quickstart.md Story 1.

### Tests for User Story 1

- [X] T009 [P] [US1] Write tests/e2e/home.spec.ts: `/` responds 200 and shows one `main` landmark with one `h1`; `/about` responds 404 (FR-002)
- [X] T010 [P] [US1] Write tests/unit/tooling.test.ts: the major version in `.nvmrc` equals the range in package.json `engines.node`, and `.npmrc` contains `engine-strict=true` (FR-003)

### Implementation for User Story 1

- [X] T011 [US1] Write the placeholder page in src/app/page.tsx as unstyled semantic HTML (`main`, `h1`, one short paragraph naming the app), with no hex, font, size or spacing values and no import from `@/server/*` (Constitution Check III; FR-008a)
- [X] T012 [US1] Set up src/app/layout.tsx (`<html lang="en">`, metadata title "GithubSanctum") and reduce src/app/globals.css to the Tailwind import only (the Hallmark stamp is added in T037)
- [X] T013 [US1] Confirm no secret is needed: `npm ci && npm run build && npm start` succeeds with no `.env` present, and the e2e and unit tests from T009 and T010 pass (FR-004, Story 1 scenario 4)

**Checkpoint**: User Story 1 works on its own. Its page quality gates run once the tooling from User Story 4 exists (T038 to T041).

---

## Phase 4: User Story 2 - Local database ready for later features (Priority: P1)

**Goal**: One command starts PostgreSQL; versioned migrations create the `app_meta` baseline table repeatably; a connectivity check fails clearly when the database is down.

**Independent Test**: quickstart.md Story 2: `db:up`, `db:check -- --wait`, `db:migrate` twice (second run changes nothing), `test:integration`, then stop the database and see the actionable `db:check` message.

### Tests for User Story 2

- [X] T014 [P] [US2] Write tests/integration/global-setup.ts: run the connectivity check from scripts/db-check.ts once before the integration project and, if it fails, stop with its single actionable message instead of letting each test time out (research section 4)
- [X] T015 [P] [US2] Write tests/integration/migrations.test.ts: after migration, table `app_meta` exists with exactly one row `schema_marker` = `baseline`; running the migrator a second time applies no migration and leaves the row count and `updated_at` unchanged (FR-007, data-model.md)
- [X] T016 [P] [US2] Write tests/integration/db-check.test.ts: with `DATABASE_URL` pointing at an unused port, the check exits non-zero within 5 seconds with a message that names `npm run db:up` and `podman machine start`; with `DATABASE_URL` unset, the message says to copy `.env.example` to `.env` (FR-008, Story 2 scenario 3)

### Implementation for User Story 2

- [X] T017 [P] [US2] Create compose.yaml: image `docker.io/library/postgres:17` (fully qualified, research 5a), port `127.0.0.1:5432:5432`, named volume, `pg_isready` healthcheck, `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}` so it refuses to start without it; no Docker-only extensions
- [X] T018 [P] [US2] Create .env.example with placeholder-only values for `DATABASE_URL` (pointing at `127.0.0.1:5432`) and `POSTGRES_PASSWORD`, and a commented optional `CHROME_PATH`; confirm `.gitignore` excludes `.env` and keeps `.env.example` (FR-006)
- [X] T019 [US2] Add the `db:up` script (`podman compose up -d`) to package.json, start the database, and confirm `127.0.0.1:5432` is reachable from Windows (completes the research 5a open item from T001)
- [X] T020 [P] [US2] Create src/lib/env.ts: a Zod schema for `DATABASE_URL`, parsed lazily by a getter so importing the module never throws when the variable is absent (FR-008a)
- [X] T021 [P] [US2] Define the `app_meta` table (`key` text primary key, `value` text not null, `updated_at` timestamptz not null default now) in src/server/db/schema.ts per data-model.md
- [X] T022 [US2] Create drizzle.config.ts (schema `src/server/db/schema.ts`, out `drizzle/`, dialect postgresql, credentials from src/lib/env.ts), run `drizzle-kit generate`, then append `INSERT INTO app_meta (key, value) VALUES ('schema_marker', 'baseline') ON CONFLICT DO NOTHING;` to the generated SQL in drizzle/ before it is committed; add the `db:migrate` script (`drizzle-kit migrate`) to package.json
- [X] T023 [US2] Create src/server/db/client.ts: a lazily created Drizzle client on the `postgres` driver, imported by nothing the page loads
- [X] T024 [US2] Write scripts/db-check.ts (run with `tsx`): connect with a short timeout, print a success line on success; on failure print an actionable message (database down → `npm run db:up`, Podman machine stopped → `podman machine start`, `DATABASE_URL` missing → copy `.env.example`); `--wait` polls for up to 30 seconds; add the `db:check` script to package.json
- [X] T025 [US2] Run quickstart.md Story 2 end to end and confirm T014 to T016 pass; confirm the home page still loads with the database stopped (Story 1 scenario 2a)

**Checkpoint**: User Stories 1 and 2 both work independently.

---

## Phase 5: User Story 4 - Quality gates run on every pull request and block merge (Priority: P1)

**Goal**: Every check is one npm script, the same scripts run in GitHub Actions, and one aggregate `CI gate` job blocks merge when any check fails.

**Independent Test**: `npm run verify` passes locally; a pull request shows the jobs `static`, `unit`, `integration`, `e2e`, `visual`, `perf`, `sloplint` and `CI gate`; a deliberate violation per check type fails `CI gate` (quickstart.md Story 4, SC-004).

### Tests for User Story 4

- [X] T026 [P] [US4] Write tests/e2e/a11y.spec.ts: run `@axe-core/playwright` on `/` with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and fail on any violation, reporting rule id and node (FR-014, FR-021)
- [X] T027 [P] [US4] Write tests/e2e/inp.spec.ts: load `web-vitals` in the page, perform real keyboard and pointer interactions, read `onINP` with `reportAllChanges`, fail if no INP value is observed at all, and fail if INP is 200 ms or more (FR-016; research section 8)
- [X] T028 [P] [US4] Write tests/e2e/visual.spec.ts: `toHaveScreenshot` of `/` with zero allowed pixel difference and animations disabled, one baseline per width (FR-015)
- [X] T029 [P] [US4] Write tests/unit/ci-image.test.ts: the Playwright container image tag in .github/workflows/ci.yml equals the installed `@playwright/test` version (research section 7)
- [X] T030 [P] [US4] Write scripts/lockfile-guard.mjs: fail with a clear message if `git ls-files` lists `pnpm-lock.yaml`, `yarn.lock` or any lockfile other than `package-lock.json` (research section 3)

### Implementation for User Story 4

- [X] T031 [US4] Re-confirm with the installed Lighthouse CI version that navigation mode still has no INP (research section 8); if INP is available, assert it there instead, delete tests/e2e/inp.spec.ts and remove the deviation from Complexity Tracking in specs/001-project-scaffold/plan.md
- [X] T032 [US4] Create lighthouserc.json: collect from the production server (`npm run start`), `numberOfRuns: 3`, assertions LCP < 2500 ms, CLS < 0.1 and a TBT budget as the responsiveness proxy, using the median; add the `perf` script (`lhci autorun`) to package.json (FR-016)
- [X] T033 [US4] Add `puppeteer-core` as a devDependency and write scripts/sloplint-gate.mjs: start the production server on a free port, run `node .claude/skills/hallmark/scripts/sloplint.mjs src/app --url http://127.0.0.1:<port>/ --render --json`, and exit non-zero unless `summary.render === "ran"`, fails are 0 and unwaived REFLEX are 0; use `CHROME_PATH` or default to the Playwright Chromium; add the `sloplint` script to package.json (FR-017; research section 9)
- [X] T034 [US4] Write scripts/visual-update.mjs: run the pinned Playwright image through Podman with the repository mounted, named volumes for `node_modules` and `.next`, then `npm ci`, `npm run build` and the visual spec with `--update-snapshots`; add the `test:visual:update` script to package.json; generate and commit the three baselines in tests/e2e/ (research sections 5a and 7)
- [X] T035 [US4] Add the `verify` script to package.json, chaining with `&&` only (Windows and POSIX): `typecheck`, `lint`, `format:check`, `test:unit`, `build`, `test:e2e`, `perf`, `sloplint` (contracts/commands.md)
- [X] T036 [US4] Write .github/workflows/ci.yml per contracts/ci-checks.md: triggers `pull_request` and `workflow_dispatch`, a concurrency group that cancels superseded runs, jobs `static` (typecheck, lint, format:check, lockfile guard), `unit`, `integration` (PostgreSQL service container with a throwaway password, then `db:migrate` and `test:integration`), `e2e` and `visual` (in the pinned Playwright image; `visual` uploads diff images on failure and never updates baselines), `perf` and `sloplint` (Chrome), each starting with `npm ci`; and `CI gate` that `needs` all of them, runs `if: always()` and fails unless every needed job succeeded; no job uses a secret
- [X] T037 [US4] Add the Hallmark stamp, critique line and any waivers (gate, guard evidence, reason pointing to the Design foundation feature) in sloplint's format within the first 40 lines of src/app/globals.css; fix any Floor gate in the scaffold CSS instead of weakening the gate (plan, Risks)

### Page quality gates for the home page (constitution IV, VI, VII, VIII; covers User Story 1's page)

- [X] T038 [US4] Run `npm run build && npm run sloplint` and get zero FAIL and zero unwaived REFLEX with render tier "ran"
- [X] T039 [US4] Check accessibility of `/`: `npm run test:e2e` (axe at WCAG 2.2 AA), then by hand: keyboard-only navigation and a visible `:focus-visible` outline (browser default until tokens exist); the page has no animation, so reduced-motion needs no fallback yet
- [X] T040 [US4] Run `npm run test:visual` with the committed baselines at 375, 768 and 1280 px: zero differences
- [X] T041 [US4] Run `npm run perf`: median LCP < 2.5 s and CLS < 0.1, and INP < 200 ms from T027 (SC-006)

**Checkpoint**: `npm run verify` passes locally, and the workflow file is ready for the first pull request.

---

## Phase 6: User Story 3 - GitHub integration module skeleton tested against fixtures (Priority: P2)

**Goal**: One server-only module through which all GitHub access will pass, with no operations, tested only against recorded fixtures; any other outbound request fails the test.

**Independent Test**: With the network disconnected, `npm run test:unit` passes using only fixtures; a test calling an unrecorded path fails with the fixture message (quickstart.md Story 3, SC-005).

### Tests for User Story 3

- [X] T042 [P] [US3] Write tests/unit/github/transport.test.ts: `githubFetch('/rate_limit')` calls the injected `fetch` with `GITHUB_API_BASE_URL + path` and the standard headers (`Accept: application/vnd.github+json`, `X-GitHub-Api-Version`, a generic `User-Agent`), sends no `Authorization` header, and rejects an absolute URL (contracts/github-transport.md)
- [X] T043 [P] [US3] Write tests/unit/github/contract.test.ts: `GET /rate_limit` is served from the seed fixture; `githubFetch('/nonexistent')` fails with `No recorded fixture for GET /nonexistent. Record one (see tests/fixtures/github/README.md).`; a request to any other host fails (Story 3 scenarios 1 to 3)
- [X] T044 [P] [US3] Write tests/unit/github/exports.test.ts: the module's exports are exactly `githubFetch` and `GITHUB_API_BASE_URL` (Story 3 scenario 4)

### Implementation for User Story 3

- [X] T045 [P] [US3] Implement src/server/github/transport.ts (`githubFetch(path, init?, options?)`, base URL overridable for tests, standard headers, injectable `fetch`, absolute URLs rejected, never reads or logs a token) and src/server/github/index.ts exporting only `githubFetch` and `GITHUB_API_BASE_URL`
- [X] T046 [P] [US3] Write tests/support/fixtures.ts: load every JSON file in tests/fixtures/github/, validate each with a Zod schema matching the contract format, and fail the run on a malformed file
- [X] T047 [US3] Write tests/support/msw-server.ts: build MSW handlers from the loaded fixtures (match by method and path on the base URL) with `onUnhandledRequest` throwing the exact "No recorded fixture" message, plus an offline guard that fails any request to another host; register it as a `setupFiles` entry for the `unit` project in vitest.config.ts
- [X] T048 [P] [US3] Add the seed fixture tests/fixtures/github/get-rate_limit.json (status 200, content-type, minimal body, `recordedAt`, `note`; no token or private data)
- [X] T049 [P] [US3] Write tests/fixtures/github/README.md (how to record a fixture with `gh api`, strip private data, name it `<method>-<path-slug>.json`, run `npm run test:unit`; FR-011) and src/server/github/README.md (the module is the only GitHub access point; later features that call GitHub from server code must point it at a local fixture server in e2e)
- [X] T050 [US3] Disconnect the network and run `npm run test:unit`: everything passes and no request reaches GitHub (SC-005) (2026-12-12: run with a preload that fails and logs every DNS lookup of a non-loopback host; 533/533 pass and no lookup was attempted; the preload was shown to catch `fetch('https://api.github.com')`)

**Checkpoint**: All four user stories work independently.

---

## Phase 7: Polish & Acceptance

**Purpose**: Documentation, the one-time acceptance checks and the manual repository setting.

- [X] T051 Write README.md per FR-022: prerequisites (Node 22 via nvm, Podman machine started, `podman-compose` provider, Chrome or the Playwright Chromium), setup (`npm ci`, copy `.env.example` to `.env`), how to start the app and the database, every script from contracts/commands.md and what its failure looks like, how to update visual baselines (`npm run test:visual:update`, never in CI), how to record a fixture, and the manual branch-protection steps from contracts/ci-checks.md
- [X] T052 [P] Scan tracked files for credential patterns and confirm `git ls-files ".env*"` lists only `.env.example` and only `package-lock.json` is tracked as a lockfile (SC-010)
- [X] T053 Run quickstart.md from a clean clone, Stories 1 to 4, and time Story 1 against the 15-minute target (SC-001)
- [X] T054 Run `npm run test:visual` ten consecutive times with zero differences (SC-007)
- [X] T055 Open the feature pull request and confirm all eight jobs run with no manual step, `CI gate` passes, and the whole pipeline finishes in under 15 minutes (SC-003, SC-009) (2026-12-12: PR #1 run 48384928861, 8 checks (7 jobs and `CI gate`) all pass, no environment or approval step in the workflow, 1 min 29 s start to finish)
- [ ] T056 Once, open one throwaway pull request per check type (type, lint, format, unit, integration, e2e, accessibility, visual, performance, sloplint) with a deliberate violation, confirm `CI gate` fails and merge is blocked, record the results in the feature pull request description, and close the throwaway PRs (SC-004)
- [ ] T057 After merge, the repository owner enables branch protection on `main` requiring the `CI gate` check, following the README steps (manual setting; plan, Risks)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies. T001 first (toolchain), then T002, then T003 to T006.
- **Foundational (Phase 2)**: depends on Setup; blocks all stories.
- **US1 (Phase 3)**: depends on Foundational only.
- **US2 (Phase 4)**: depends on Foundational only; independent of US1 (the page never imports the database).
- **US4 (Phase 5)**: depends on US1 (it gates the home page) and US2 (the `integration` CI job). Its page quality gates (T038 to T041) close US1's page.
- **US3 (Phase 6)**: depends on Foundational only. It can run in parallel with US1, US2 and US4; its tests then join the `unit` CI job automatically.
- **Polish (Phase 7)**: depends on all stories.

### Within Each Story

- Tests first, and they fail before implementation.
- Schema (T021) before migrations (T022) before the client (T023); the connectivity check (T024) before running the integration suite (T025).
- The check scripts (T032 to T035) before the workflow (T036); the stamp (T037) before the sloplint gate run (T038).

### Parallel Opportunities

- Setup: T004, T005 and T006 together.
- US1: T009 and T010 together.
- US2: T014, T015 and T016 together; T017, T018, T020 and T021 together.
- US4: T026 to T030 together.
- US3: T042, T043 and T044 together; T045, T046, T048 and T049 together. The whole of US3 can run alongside US1 and US2.

---

## Parallel Example: User Story 2

```text
Task: "Write tests/integration/global-setup.ts (connectivity check before the suite)"
Task: "Write tests/integration/migrations.test.ts (baseline table, idempotent second run)"
Task: "Write tests/integration/db-check.test.ts (actionable error when unreachable)"

Task: "Create compose.yaml (postgres, 127.0.0.1 only, healthcheck)"
Task: "Create .env.example (placeholders only)"
Task: "Create src/lib/env.ts (lazy Zod parse)"
Task: "Define app_meta in src/server/db/schema.ts"
```

## Parallel Example: User Story 3

```text
Task: "Write tests/unit/github/transport.test.ts"
Task: "Write tests/unit/github/contract.test.ts"
Task: "Write tests/unit/github/exports.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1)

1. Phase 1 Setup, Phase 2 Foundational.
2. Phase 3 User Story 1: the app builds and serves the placeholder page.
3. Stop and validate with quickstart.md Story 1.

### Incremental Delivery

1. Setup + Foundational → empty project with test runners.
2. US1 → running placeholder page (MVP).
3. US2 → local database with repeatable migrations.
4. US4 → all checks as scripts and the CI workflow with `CI gate`; the home page passes its quality gates.
5. US3 → GitHub module skeleton with fixture-only tests.
6. Polish → README, acceptance checks, branch protection.

---

## Notes

- [P] tasks touch different files and do not depend on incomplete tasks.
- Every script must run under both `cmd.exe` and POSIX shells: no inline `VAR=x cmd`, only `&&` (contracts/commands.md).
- Commit after each task or logical group; never commit `.env`.
- No task writes to GitHub from the app; the only GitHub actions are the developer's own pull requests (spec, Safety & Permissions).
