# Contract: Commands

Every check is one npm script, run as `npm run <name>`. CI calls these scripts and nothing else for its checks, so a local
run and a pull-request run give the same result (FR-020). Exit code 0 means pass; non-zero means
fail. Each failure must name the failing check and give file, rule, metric value or diff (FR-021). Scripts must run under both `cmd.exe` and POSIX shells (this machine is Windows, CI is Linux): no inline `VAR=x cmd`, only `&&` chaining.

| Script | Check / action | Needs database | Needs Podman | Fails when |
|--------|----------------|:--------------:|:------------:|------------|
| `dev` | start the dev server | no | no | not a check |
| `build` | production build | no | no | build error |
| `start` | serve the production build | no | no | not a check |
| `typecheck` | strict TypeScript | no | no | any type error |
| `lint` | ESLint | no | no | any error |
| `format:check` | Prettier check | no | no | any unformatted file |
| `test:unit` | Vitest `unit` project, including GitHub contract tests and tooling guards | no | no | any failing test, or any request not served by a fixture |
| `test:integration` | Vitest `integration` project | **yes** | no | any failing test; database unreachable gives one clear message |
| `test:e2e` | Playwright: home page, no other pages, accessibility (WCAG 2.2 AA), INP | no | no | any failing test or axe violation, INP >= 200 ms, no interaction observed |
| `test:visual` | Playwright screenshots at 375, 768, 1280 px | no | CI image / local via Podman | any pixel difference from the baseline |
| `test:visual:podman` | `test:visual` inside the pinned Playwright image (the local way to compare) | no | **yes** | any pixel difference from the baseline |
| `test:visual:update` | regenerate baselines in the pinned Playwright image | no | **yes** | not a check; the only way baselines change |
| `lockfile:check` | `scripts/lockfile-guard.mjs` (CI `static` job) | no | no | a lockfile other than `package-lock.json` is tracked |
| `perf` | Lighthouse CI, 3 runs, median | no | no | LCP >= 2500 ms, CLS >= 0.1, or TBT over its proxy budget |
| `sloplint` | Hallmark gate via `scripts/sloplint-gate.mjs` | no | no | any FAIL, any unwaived REFLEX, or render did not run |
| `db:up` | start the local PostgreSQL (`podman compose up -d`) | n/a | **yes** | Podman machine stopped or no compose provider |
| `db:migrate` | apply versioned migrations (repeatable) | **yes** | no | migration error |
| `db:check` | connectivity check (`-- --wait` polls up to 30 s after `db:up`) | **yes** | no | unreachable, with an actionable message |
| `verify` | typecheck, lint, format:check, test:unit, build, test:e2e, perf, sloplint (no database, no Podman) | no | no | the first failing step |

`test:integration` and `test:visual` are not part of `verify`, because they need the database and the
pinned image respectively; their quickstart steps are listed separately.

## Environment

| Variable | Used by | Source |
|----------|---------|--------|
| `DATABASE_URL` | `db:*`, `test:integration`, `src/server/db` | local `.env` (gitignored); placeholder in `.env.example` |
| `POSTGRES_PASSWORD` | `compose.yaml` | local `.env`; compose refuses to start if unset |
| `POSTGRES_PORT` | `compose.yaml` | optional; host port, default 5432 (set it when another PostgreSQL uses 5432, and match `DATABASE_URL`) |
| `CHROME_PATH` | `sloplint` | optional; defaults to the Playwright Chromium |

No variable is a secret in this feature, and none is needed for `build`, `test:unit`, `test:e2e`,
`test:visual`, `perf` or `sloplint`.
