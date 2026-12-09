# Quickstart: Validate the Scaffold

Run these after implementation to prove each user story. Commands are defined in
[contracts/commands.md](./contracts/commands.md); the schema is in [data-model.md](./data-model.md).

## Prerequisites

- Node 22 (`nvm use`; `.nvmrc` pins it). Setup fails early on any other major version. This machine
  currently has Node 24, so switch first.
- npm (ships with Node).
- Podman, with its machine running: `podman machine start`. Needed for the local database and for
  regenerating visual baselines.
- A compose provider for `podman compose`: `uv tool install podman-compose` (neither
  `podman-compose` nor `docker-compose` is installed on this machine yet).
- Chrome or Chromium for the performance and sloplint checks (Playwright installs one).

## Story 1: run locally (SC-001)

1. `npm ci`
2. `npm run build && npm start`
3. Open `http://localhost:3000/`. Expect one neutral placeholder page.
4. Open `http://localhost:3000/about`. Expect the default 404 (no other pages).
5. Stop the database if running and reload `/`. Expect no change and no error.

## Story 2: database (SC-002)

1. Copy `.env.example` to `.env` and keep the placeholder values (local-only database).
2. `npm run db:up`, then `npm run db:check -- --wait`. Expect a success message.
3. `npm run db:migrate` twice. The second run applies nothing and exits 0.
4. `npm run test:integration`. Expect the baseline table and marker row to be verified.
5. `podman compose stop`, then `npm run db:check`. Expect a clear message telling you how to start it.

## Story 3: GitHub skeleton (SC-005)

1. Disconnect from the network.
2. `npm run test:unit`. Expect all tests to pass, using only fixtures.
3. Add a temporary test that calls `githubFetch('/nonexistent')`. Expect a failure naming the missing
   fixture. Remove the test.

## Story 4: gates (SC-003, SC-004, SC-006 to SC-009)

Local, no database or Podman needed: `npm run verify` (typecheck, lint, format, unit, build, e2e with
accessibility and INP, performance, sloplint). Expect zero failures.

Then, with Podman running: `npm run test:visual:podman` (runs `test:visual` in the pinned image;
a direct run on Windows or macOS never matches the Linux baselines). Expect zero screenshot
differences at 375, 768 and 1280 px; run it ten times (SC-007).

On GitHub: open a pull request. Expect the jobs `static`, `unit`, `integration`, `e2e`, `visual`,
`perf`, `sloplint` and `CI gate`. Then, once, open one throwaway PR per check type with a deliberate
violation and confirm `CI gate` fails and merge is blocked.

## Final scans (SC-010)

- No tracked file contains a credential pattern; `git ls-files .env*` lists only `.env.example`.
- `package.json` `engines` and `.nvmrc` both say Node 22; only `package-lock.json` is tracked.
