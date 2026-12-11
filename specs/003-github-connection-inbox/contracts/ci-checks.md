# Contract: CI checks and the fixture stack

Extends [`specs/002-design-foundation/contracts/ci-checks.md`](../../002-design-foundation/contracts/ci-checks.md).
No job is added, so `ci-gate`'s `needs` list stays the same. Every check is an `npm run` script, run by
CI and locally alike. No job uses a secret, and no job reaches the real GitHub API (Constitution XIV).

## The fixture stack

`npm run stack:fixture` runs `tsx scripts/fixture-stack.ts`. In order:

1. Start the fixture GitHub server (`tests/support/github-fixture-server.ts`) on `127.0.0.1:4010`. It
   serves the recorded fixtures (REST by method and path, GraphQL by `operationName`), refuses anything
   that is not a `GET` or a read-only `POST /graphql`, and has a control endpoint:
   `POST /__control {"mode": "ok" | "unauthorized" | "missing_scope" | "extra_scope" | "sso_partial" | "rate_limited" | "server_error"}`
   and `POST /__reset` (reseed). The control endpoint is on the fixture server only, never on the app.
2. Apply migrations through Drizzle's programmatic migrator to a database of its own, `sanctum_e2e`,
   created next to the one in `DATABASE_URL` if missing, so the stack never touches the data of the
   database the app itself uses. (The integration tests do the same with `sanctum_test`.)
3. Reset the tables and seed by running the **real** fetch pipeline against the fixture server, with data
   built from the 002 sample set (`tests/support/seed-from-sample.ts`), so every CI, review, draft and
   size case is present.
4. Start `next start -H 127.0.0.1` with `GITHUB_TOKEN=fixture-token` (a placeholder, not a secret),
   `GITHUB_API_BASE_URL=http://127.0.0.1:4010`, `SANCTUM_BACKGROUND=off`,
   `SANCTUM_FIXED_NOW=2026-12-10T08:00:00.000Z` (the 002 `SAMPLE_NOW`, so relative times and the "Last
   fetched" label match the sample set) and `SANCTUM_FIXTURE_TOOLS=tests/support/fixture-tools.json`.

It exits when the app exits, and prints the URL when ready. Used by: Playwright's `webServer`
(replacing `npm run start`), Lighthouse CI's `startServerCommand`, and `scripts/sloplint-gate.mjs`.

## CI job changes (`.github/workflows/ci.yml`)

| Job | Change |
|-----|--------|
| `static` | Adds `npm run build` and then `npm run check:bundle` after the existing design checks |
| `unit` | Unchanged command; the unit and contract tests added by this feature run here |
| `integration` | Unchanged command; new integration tests run against the existing PostgreSQL service |
| `e2e`, `visual`, `perf`, `sloplint` | Each gets the same `postgres:17` service block and `DATABASE_URL` as `integration` (throwaway values, not secrets) and starts the app through the fixture stack |
| `ci-gate` | Unchanged |

`playwright.config.ts`: `webServer.command` becomes `npm run stack:fixture`; the projects `w375`, `w768`,
`w1280` run the read-only tests in parallel. Tests that change settings or runs are tagged `@stateful`
and run afterwards, one at a time, by a second invocation (`npm run test:e2e` is
`playwright test --grep-invert "@visual|@stateful"` then `playwright test --grep @stateful
--project=w1280 --workers=1`); each calls `POST /__reset` before each test. The visual script
(`npm run test:visual:update`) runs the container with `--network=host` and the host's `DATABASE_URL`
passed in the environment, so the stack can reach the database container of the same Podman machine.

## New and changed scripts

| Script | Runs in | Fails when |
|--------|---------|------------|
| `npm run check:bundle` | `static` (after `npm run build`) | any file under `.next/static` mentions `@octokit`, `GITHUB_TOKEN`, `ghp_`, `github_pat_` or a `src/server` path (the token and the server modules never reach the browser) |
| `npm run stack:fixture` | e2e, visual, perf, sloplint | any step above fails (it never starts the app on a half-built state) |
| `npm run service:install` / `service:uninstall` / `service:status` | manual | not a CI check; documented in the README and quickstart |

Unit tests for `check:bundle` (a bad and a good fixture directory) run in the `unit` job.

## Changed checks

| Check | Change |
|-------|--------|
| `npm run lint` | `eslint.config.mjs`: the server-import ban now targets `src/components/**` and any `"use client"` file; `page.tsx`, `layout.tsx`, `actions.ts`, `route.ts` under `src/app` may import `src/server` |
| `npm run check:tokens`, `check:contrast`, `check:hairline` | Unchanged scripts; they now scan the new Setup and inbox files. `check:hairline` must still find exactly one wrapper user (`InboxState.tsx`) |
| `npm run sloplint` | Views: `/`, the seven `/?state=…` addresses (adds `service-down`), `/setup/connections`, `/setup/schedule`, `/setup/repositories`. Zero FAIL, REFLEX fixed or waived with a reason |
| `npm run test:e2e` (axe) | Every new view, light and dark; forced-colors run on the default view and on `/setup/connections` |
| `npm run test:visual` | Baselines: default inbox, the seven state addresses, the out-of-date notice view, and each Setup section, at 375/768/1280 px (inbox default and Setup sections in both themes). Superseded 002 baselines are regenerated |
| `npm run perf` | Adds `/setup/connections`, `/setup/schedule`, `/setup/repositories`; same thresholds |
| INP test | Adds typing in the repository picker search |
| `tests/unit/github/exports.test.ts` | Asserts the new export list from [github-operations.md](./github-operations.md) |
| `tests/unit/github/transport.test.ts`, `tests/support/fixtures.ts` | Fixture loader accepts `request.operation` and the `x-github-sso` header; message names the operation |
| `tests/integration/migrations.test.ts` | Asserts the five new tables exist after migrate and that a second run changes nothing |

## Failure behaviour

A check that cannot run (no database, fixture server not started, Chrome missing) fails; it never passes
vacuously. A visual baseline is changed only through `npm run test:visual:update`, never in CI.
