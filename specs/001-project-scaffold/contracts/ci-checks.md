# Contract: CI Checks

Workflow: `.github/workflows/ci.yml`. Triggers: `pull_request` and `workflow_dispatch`. A new push to
a PR cancels the superseded run. No job uses a secret, so forked PRs run the full set. Every job starts with `npm ci` and then runs `npm run <script>`. CI runs on GitHub-hosted runners, which have their own container support, so the local choice of Podman does not affect the PostgreSQL service container.

| Job (check name) | Runs | Environment | Extra |
|------------------|------|-------------|-------|
| `static` | `typecheck`, `lint`, `format:check`, lockfile guard | `ubuntu-latest` | fails if a lockfile other than `package-lock.json` is tracked |
| `unit` | `test:unit` | `ubuntu-latest` | no network needed |
| `integration` | `db:migrate`, `test:integration` | `ubuntu-latest` + PostgreSQL service container | the only job with a database |
| `e2e` | `build`, `test:e2e` | Playwright image at the pinned tag | no database |
| `visual` | `build`, `test:visual` | Playwright image at the pinned tag | uploads diff images on failure; never updates baselines |
| `perf` | `build`, `perf` | `ubuntu-latest` + Chrome | Lighthouse CI, 3 runs |
| `sloplint` | `build`, `sloplint` | `ubuntu-latest` + Chrome | render must run |
| **`CI gate`** | nothing; aggregates | `ubuntu-latest` | `needs` all jobs above, `if: always()`, fails unless every one succeeded |

## Merge protection

Branch protection on `main` requires one status check: **`CI gate`**. Because it aggregates, adding,
renaming or removing a job above changes the gate's `needs` list in the same PR, where review sees it;
it cannot disappear from protection unnoticed.

Enabling the rule is a manual repository setting (the repository owner): Settings, Branches, add a
rule for `main`, enable "Require status checks to pass before merging", select `CI gate`, enable
"Require branches to be up to date". The README repeats these steps.

## Failure reporting (FR-021)

| Check | Output the developer sees |
|-------|---------------------------|
| static | file, line, rule |
| unit / integration | test name and assertion diff; database-down message with the fix |
| e2e | failing spec, axe rule id and the offending node, INP value |
| visual | expected, actual and diff images as a workflow artifact |
| perf | metric name, measured median, budget |
| sloplint | finding grade, gate id, file and line; or "render tier not run: ..." |

## Acceptance (SC-004)

Once, before the feature is accepted, a throwaway PR per check type introduces one deliberate
violation and the `CI gate` must fail. Recorded in the PR description, not kept in the repository.
