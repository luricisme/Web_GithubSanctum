# Research: Project Scaffold and Quality Pipeline

All decisions below resolve the items the spec deferred to the plan. None are blocked on
clarification. Versions are "current stable at implementation time", pinned by the lockfile.

## 1. CI service and merge blocking

- **Decision**: GitHub Actions, one workflow `ci.yml` on `pull_request` (and `workflow_dispatch`),
  with a concurrency group that cancels superseded runs. One job per check family, plus an
  aggregate job named `CI gate` that `needs` all of them and runs with `if: always()`, failing
  unless every needed job succeeded. Branch protection requires only `CI gate`.
- **Rationale**: The origin is on GitHub. A single required check means adding, renaming or
  removing a job cannot silently drop it from protection (FR-019, edge case "renamed check").
  Forked PRs work because no check needs a secret.
- **Alternatives**: Requiring each job by name in branch protection (rename breaks protection
  silently). Another CI service (extra system, no benefit).
- **Manual step**: Enabling the protection rule is a repository setting. Documented in the README.

## 2. One command per check, shared by CI and local

- **Decision**: Every check is an `npm run` script ([contracts/commands.md](./contracts/commands.md)).
  CI jobs call the scripts and add nothing else. A `verify` script runs the offline-capable subset
  locally in order.
- **Rationale**: FR-020 requires matching local and CI results; a shared script is the simplest way
  to guarantee it.
- **Alternatives**: Duplicating commands in the workflow (drift).

## 3. Type, lint, format

- **Decision**: `tsc --noEmit` with `strict: true`; ESLint flat config with the Next.js preset;
  Prettier `--check`. A static CI step also fails if a lockfile other than `package-lock.json` is tracked
  (npm, per constitution 1.1.2).
- **Rationale**: Standard for Next.js and covers FR-012 with the fewest moving parts.
- **Alternatives**: Biome (replaces two tools but diverges from the Next.js lint preset).

## 4. Unit and integration tests

- **Decision**: Vitest with two projects. `unit` needs nothing external. `integration` needs the
  database and has a global setup that runs the connectivity check first, so a stopped database
  gives one clear message instead of many timeouts.
- **Rationale**: One runner, fast, native TypeScript. Splitting by project keeps FR-008a: only
  `integration` needs PostgreSQL, and CI gives the service container to that job only.
- **Alternatives**: Jest (slower, more config for ESM and TS).

## 5. Database and migrations

- **Decision**: PostgreSQL from a Compose file (`compose.yaml`) run with Podman, bound to `127.0.0.1`, named volume,
  healthcheck. Drizzle ORM with the `postgres` driver; `drizzle-kit generate` creates versioned SQL
  in `drizzle/`; `drizzle-kit migrate` applies it using the migration journal, so a second run does
  nothing. The initial migration creates `app_meta` and inserts one marker row with
  `ON CONFLICT DO NOTHING` (clarified: one baseline table).
- **Credentials**: `.env.example` holds placeholders only; the real `.env` is copied locally and
  gitignored. Compose reads the password from `.env` and refuses to start if it is unset. In CI the
  service container uses a throwaway value that exists only for that job's lifetime and protects
  nothing (it is not a secret, and no job has a secret).
- **Rationale**: Matches constitution XIII as amended in 1.1.2 (Podman; see section 5a).
- **Alternatives**: `drizzle-kit push` (not versioned, violates "migrations only"). SQLite
  (replaced by PostgreSQL in constitution 1.1.1).

## 5a. Container runtime: Podman

- **Decision**: Use Podman, because it is what this machine has (Podman 6.0.2; Docker is absent). Keep
  `compose.yaml` runtime-neutral and run it with `podman compose`.
- **Found on this machine**: the `podman-machine-default` WSL machine exists but is stopped, and
  `podman compose` is only a wrapper that needs `podman-compose` or `docker-compose` on PATH; neither is
  installed. `uv` and `pip` are present, so `uv tool install podman-compose` is the setup step.
- **Rules for the compose file**: fully qualified image names (`docker.io/library/postgres:<tag>`),
  because Podman does not assume a default registry; port published as `127.0.0.1:5432:5432`; no
  Docker-only compose extensions; no reliance on `up --wait`, so `db:check -- --wait` polls instead.
- **Visual baseline container**: `visual-update.mjs` mounts the repo but gives the container named
  volumes for `node_modules` and `.next`, and runs `npm ci` inside. Without that, the Linux container
  would load the Windows host's native modules and overwrite its build output.
- **Not yet verified**: the Podman machine was not started during planning and no container was run.
  The first task starts the machine, installs the provider, and checks that port 5432 published from
  the WSL machine is reachable from Windows at `127.0.0.1`.
- **Verified at implementation (2026-12-10, T001/T019)**: `podman machine start` works; `uv tool
  install podman-compose` installed podman-compose 1.6.0 and `podman compose version` reports it.
  A port published from the WSL machine on `127.0.0.1` is reachable from Windows. Node 22 was not
  installed and no version manager was present, so a portable Node 22.24.0 (checksum-verified)
  was placed in `%LOCALAPPDATA%\Programs\node-v22.24.0-win-x64` and put first on `PATH`.
- **Found at implementation: port 5432 can be taken.** This machine runs a native PostgreSQL 16
  Windows service on 5432, which answered `db:check` with a login error. The compose port is
  therefore `127.0.0.1:${POSTGRES_PORT:-5432}:5432`: the default stays 5432, and `.env` can set
  `POSTGRES_PORT` (with the same port in `DATABASE_URL`). `db:check` names this cause when a login
  is rejected.
- **Alternatives**: a plain `podman run` script for PostgreSQL (drops the Compose file the
  constitution names); installing Docker (not what the developer asked for).

## 6. GitHub integration skeleton and fixtures

- **Decision**: `src/server/github/` exports one thing: `githubFetch`, a transport function that
  applies the base URL and headers and calls an injectable `fetch`. It has no GitHub operations
  (spec FR-009). All later operations, REST and GraphQL, will be built on it, and Octokit will be
  given it as its `fetch`.
- **Fixtures**: recorded responses as JSON files under `tests/fixtures/github/`, replayed by MSW in
  the Vitest setup with `onUnhandledRequest: 'error'`. Any request without a matching fixture
  fails the test with a message naming the missing fixture, including a request to the real host.
  Format in [contracts/github-transport.md](./contracts/github-transport.md).
- **Recording (FR-011)**: documented in the fixtures README: make the read-only call once with the
  developer's own credentials, strip tokens and private data, save as JSON. No recorder script yet,
  because recording needs a credential and this feature uses none. The first GitHub feature adds it.
- **Why MSW over a hand-rolled fetch stub**: it blocks `fetch` and Node `http` alike, so a later
  Octokit or `undici` call cannot bypass the guard.
- **Why no Octokit yet**: nothing calls it. Adding an unused dependency violates the minimal
  scaffold, and the constitution requires Octokit behind the module, not in this feature.
- **End-to-end tests**: this feature's pages make no GitHub request. The Playwright config sets no
  GitHub credentials. When a later feature adds server-side GitHub calls, it must point the module
  at a local fixture server; that is noted in the module README.

## 7. End-to-end, accessibility, visual regression

- **Decision**: Playwright against the production build (`next build` then `next start`). Three
  projects at widths 375, 768 and 1280 run the same specs. `@axe-core/playwright` runs with tags
  `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and fails on any violation. `toHaveScreenshot`
  runs with zero allowed pixel difference, animations disabled, and a snapshot path with no platform
  segment so there is one baseline per width.
- **Baseline environment**: CI runs the Playwright jobs in the official Playwright container image
  at a pinned tag. `npm run test:visual:update` runs the same image locally through Podman, so baselines
  are generated where they are checked. A unit test asserts that the image tag in the workflow
  equals the installed `@playwright/test` version, so a bump cannot drift unnoticed. Baselines are
  never updated by CI.
- **Rationale**: Closes the spec's deferred question about reproducing the pipeline environment.
- **Alternatives**: Per-OS baselines (three sets per width, local Windows run never matches CI);
  tolerance thresholds (hide real regressions; SC-007 requires zero differences).

## 8. Performance budget

- **Decision**: Lighthouse CI against the production build with `numberOfRuns: 3` (median used, for
  the noisy-machine edge case). Assertions: LCP < 2500 ms, CLS < 0.1, TBT as the lab proxy.
  INP < 200 ms is asserted by a Playwright test that loads `web-vitals`, performs keyboard and
  pointer interactions, and reads `onINP`.
- **Rationale**: Lighthouse's default navigation mode has no INP measurement (INP needs real
  interactions, which Lighthouse only takes in its timespan and user-flow modes, and Lighthouse CI
  runs navigation mode). TBT alone would not enforce the requirement. The first task re-confirms
  this against the installed Lighthouse CI version; if INP becomes available there, the Playwright
  test is dropped and the deviation in the plan is removed.
- **Limit**: the placeholder page has almost nothing interactive, so INP is near zero. The test
  fails if no interaction is observed at all, so it cannot pass without measuring.
- **Re-confirmed at implementation (T031)**: `@lhci/cli` 0.16.1 bundles Lighthouse 13.6.0, whose
  `interaction-to-next-paint` audit declares `supportedModes: ['timespan']`. Navigation mode still
  has no INP, so the Playwright test stays.
- **Alternatives**: Lighthouse user flows (not supported by Lighthouse CI's `autorun`).

## 9. Hallmark sloplint gate

- **Decision**: `scripts/sloplint-gate.mjs` starts the production server, runs
  `node .claude/skills/hallmark/scripts/sloplint.mjs src/app --url http://127.0.0.1:<port>/ --render --json`,
  and exits non-zero unless `summary.render === "ran"`, `fails === 0` and `reflex === 0` (waived
  REFLEX results are counted separately by sloplint). `puppeteer-core` is a devDependency (sloplint
  resolves it from the working directory) and `CHROME_PATH` points at a Chrome or the Playwright
  Chromium.
- **Rationale**: sloplint exits 0 when the render tier cannot run ("render tier not run: ..."), which
  would let the gate pass without rendering. The wrapper turns that into a failure. This is the only
  addition to the constitution's command, and it only makes the gate stricter.
- **Waivers**: recorded in the first 40 lines of `src/app/globals.css` in sloplint's waiver format
  (gate, guard evidence, reason). Floor gates cannot be waived.
- **Alternatives**: Running sloplint on a static HTML export (the page would not be rendered the way
  users see it).

## 10. Runtime and package manager

- **Decision**: Node 22 via `.nvmrc`; `package.json` `engines.node` of `>=22 <23`; `.npmrc` with
  `engine-strict=true`; `package-lock.json` is the only lockfile. A unit test asserts
  `.nvmrc` and `engines` agree (resolves the constitution 1.1.0 follow-up).
- **Local gaps found**: Node 24.18 is installed here (not 22); Podman 6.0.2 is installed with its machine stopped and no compose provider; npm 11.16 is present.
  The README states these prerequisites, and setup fails early on the Node mismatch by design.

## 11. Secrets and the repository scan

- **Decision**: No secret is required anywhere. SC-010 is verified once at acceptance by scanning
  tracked files for credential patterns, not as a recurring check, because the spec's FR list does
  not include a secret-scanning gate.
- **Alternatives**: A recurring secret-scan job (valid, but outside the stated scope; can be a later
  chore).
