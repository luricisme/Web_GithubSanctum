# GithubSanctum

A local-first web app for managing your GitHub pull requests. It runs on your own machine; there is
no hosted deployment. Product context is in [docs/product.md](docs/product.md) and the engineering
rules are in the [constitution](.specify/memory/constitution.md).

This is the project scaffold (Feature 001): one placeholder page, a local PostgreSQL database, a
GitHub integration module with no operations yet, and the full set of quality checks.

## Prerequisites

| Tool                          | Why                                                                | Check                                                           |
| ----------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------- |
| Node 22 (pinned in `.nvmrc`)  | runtime; `npm install` refuses any other major (`engine-strict`)   | `node -v`                                                       |
| npm (ships with Node 22)      | the only package manager; `package-lock.json` is the only lockfile | `npm -v`                                                        |
| Podman, machine started       | local database and visual baselines                                | `podman machine start`                                          |
| A compose provider for Podman | `podman compose` needs one on `PATH`                               | `uv tool install podman-compose`, then `podman compose version` |
| Chrome or Chromium            | performance and sloplint checks                                    | Playwright installs Chromium in setup below                     |

Switch Node with `nvm install 22 && nvm use 22` (nvm, nvm-windows or fnm). Without a version
manager, unpack the Node 22 archive from nodejs.org and put its folder first on `PATH`.

## Setup

```sh
npm ci
npx playwright install chromium
cp .env.example .env        # Windows cmd: copy .env.example .env
```

`.env` is gitignored. The values in `.env.example` are placeholders for a local-only database and
work as they are. If another PostgreSQL already listens on port 5432, set `POSTGRES_PORT` in `.env`
to a free port (for example 55432) and use the same port in `DATABASE_URL`.

No secret, token or credential is needed to build, run or test the project.

## Run the app

```sh
npm run build
npm start                   # http://localhost:3000
```

Or `npm run dev` for the development server. The app does not need the database to run.

## Run the database

```sh
npm run db:up               # podman compose up -d (PostgreSQL 17 on 127.0.0.1)
npm run db:check -- --wait  # waits up to 30 s until it answers
npm run db:migrate          # applies versioned migrations; safe to run again
```

Stop it with `podman compose stop`. The schema is in
[src/server/db/schema.ts](src/server/db/schema.ts) and documented in
[data-model.md](specs/001-project-scaffold/data-model.md). Change it only through a new
migration: edit the schema, then `npx drizzle-kit generate`, and commit the SQL in `drizzle/`.

## Checks

Every check is one npm script. CI runs the same scripts, so a local result matches the pull
request result. Exit code 0 is a pass.

| Script                       | What it checks                                                                    | Fails when                                                              |
| ---------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `npm run typecheck`          | strict TypeScript                                                                 | any type error (file, line, message)                                    |
| `npm run lint`               | ESLint, including "pages never import `src/server`"                               | any lint error (file, line, rule)                                       |
| `npm run format:check`       | Prettier                                                                          | any unformatted file (run `npx prettier --write .`)                     |
| `npm run lockfile:check`     | npm is the only package manager                                                   | a lockfile other than `package-lock.json` is tracked                    |
| `npm run check:tokens`       | no raw colour, font, size or spacing value outside `src/styles/tokens.css`        | a literal value (file:line and the value)                               |
| `npm run check:contrast`     | WCAG AA contrast of every pair in `src/styles/contrast-pairs.json`, light + dark  | a pair below its minimum, or a missing token (theme, tokens, ratio)     |
| `npm run check:hairline`     | the Hairline figure is reached only through `HairlineFigure.tsx`                  | another file imports the figure or engine, or the wrapper               |
| `npm run test:unit`          | Vitest unit tests, GitHub contract tests, tooling guards                          | a failing test, or any request not served by a recorded fixture         |
| `npm run test:integration`   | Vitest against the database (start it first)                                      | a failing test; a stopped database gives one message with the fix       |
| `npm run test:e2e`           | Playwright on the production build: pages, accessibility (axe, WCAG 2.2 AA), INP  | a failing test, an axe violation (rule and node), INP of 200 ms or more |
| `npm run test:visual`        | screenshots at 375, 768 and 1280 px                                               | any pixel difference; diff images land in `test-results/`               |
| `npm run test:visual:podman` | the same, inside the pinned Playwright image (use this locally)                   | any pixel difference                                                    |
| `npm run test:visual:update` | regenerates the baselines in the pinned image                                     | not a check                                                             |
| `npm run perf`               | Lighthouse CI, 3 runs, median (run `npm run build` first)                         | LCP of 2.5 s or more, CLS of 0.1 or more, TBT over 200 ms               |
| `npm run sloplint`           | Hallmark sloplint gate on `/` and the six state addresses, rendered (build first) | any FAIL, any unwaived REFLEX, or the render tier did not run           |
| `npm run db:check`           | database connectivity                                                             | unreachable, with the command that fixes it                             |
| `npm run verify`             | typecheck, lint, format, design checks, unit, build, e2e, perf, sloplint in order | the first failing step                                                  |

`verify` needs neither the database nor Podman. Run `test:integration` and `test:visual:podman`
separately.

`perf` uses the Chrome that Lighthouse finds (set `CHROME_PATH` to choose one). `sloplint` uses
`CHROME_PATH`, or the Playwright Chromium.

## Inbox states

The home page is a mock inbox on bundled sample data. Each state has its own address, so it can be
reviewed and screenshotted:

| Address                     | State                                 |
| --------------------------- | ------------------------------------- |
| `/`                         | the populated inbox                   |
| `/?state=loading`           | loading (skeleton rows)               |
| `/?state=empty-none`        | empty: nothing open (Hairline figure) |
| `/?state=empty-hidden`      | empty: no repositories selected       |
| `/?state=empty-unconnected` | empty: not connected to GitHub        |
| `/?state=empty-no-match`    | empty: filters match nothing          |
| `/?state=failed`            | fetch failed (no figure)              |

An unknown or repeated value shows the populated inbox. The design system is `design.md` and
`src/styles/tokens.css`; they change only through a dedicated spec.

## Visual baselines

The baselines in `tests/e2e/visual.spec.ts-snapshots/` cover the default inbox in light and dark
and each state in light, at 375, 768 and 1280 px (24 images). They are generated in the same
Playwright image
CI uses, so they match pixel for pixel. Screenshots taken directly on Windows or macOS will not
match. To compare locally, use `npm run test:visual:podman`.

When a change to the page is intended:

```sh
npm run test:visual:update
```

Review the new images before committing them. CI never updates baselines: a difference fails the
`visual` job and uploads the expected, actual and diff images as the `visual-diffs` artifact.

## GitHub fixtures

Tests never call the real GitHub API. All GitHub access goes through
[src/server/github](src/server/github/README.md), and unit tests answer it from recorded files in
[tests/fixtures/github](tests/fixtures/github/README.md). That README explains how to record a
fixture with `gh api` and strip private data before saving it.

## Continuous integration

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every pull request with the jobs
`static`, `unit`, `integration`, `e2e`, `visual`, `perf` and `sloplint`, then `CI gate`, which
fails unless every one of them succeeded. No job needs a secret, so pull requests from forks run
the full set.

### Branch protection (one-time, repository owner)

Branch protection should require only `CI gate`. Adding or renaming a job then changes the gate in
the same pull request, so no check can drop out silently.

1. On GitHub, open **Settings → Branches** and add a branch protection rule for `main`.
2. Enable **Require status checks to pass before merging**.
3. Search for and select **CI gate** (it appears after the workflow has run once).
4. Enable **Require branches to be up to date before merging**.
5. Save the rule.
