# Implementation Plan: Project Scaffold and Quality Pipeline

**Branch**: `001-project-scaffold` | **Date**: 2026-12-10 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-project-scaffold/spec.md`

## Summary

Create the Next.js app skeleton (one placeholder home page, no other routes), a local PostgreSQL
database (a Compose file run with Podman, Drizzle, one baseline table), and a GitHub integration module that is a
transport skeleton only, tested against recorded fixtures with all other network traffic blocked.
Wrap it in a quality pipeline: type check, lint, format, unit, integration, end-to-end,
accessibility, visual regression (375/768/1280px), performance budget, and the Hallmark sloplint
gate. Every check is an `npm run` script, and the GitHub Actions workflow calls those same scripts, so
local and pull-request results agree (FR-020). One aggregate "CI gate" job depends on all of them,
so branch protection requires a single check and no check can be dropped silently (FR-019).

Three findings from research shape the design (see [research.md](./research.md)):

1. **sloplint passes vacuously when it cannot render.** Without puppeteer-core or Chrome it prints
   "render tier not run" and exits 0. The gate wrapper reads `--json` and fails unless
   `summary.render` is `"ran"`.
2. **Lighthouse cannot measure INP in its default (navigation) mode.** Lighthouse CI asserts LCP and
   CLS (plus TBT as the lab proxy for responsiveness); INP is asserted by a Playwright test using
   `web-vitals`. This is a deliberate split of constitution VII's "enforced with Lighthouse CI"
   (see Complexity Tracking).
3. **Visual baselines are platform-sensitive.** CI runs Playwright inside the official Playwright
   image, and a local command runs the same image, so baselines match. Podman is therefore a
   prerequisite for updating baselines, not only for the database.

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (`.nvmrc`; mirrored in `package.json`
`engines` with `engine-strict=true` in `.npmrc`, which is how FR-003 fails early)

**Primary Dependencies**: Next.js (App Router), React, Tailwind CSS v4 (CSS import only; no
`shadcn init` until Design foundation, see Constitution Check III), Zod (environment parsing),
Drizzle ORM + drizzle-kit + `postgres` driver, MSW (fixture replay and network blocking in tests).
Octokit is deferred to the first feature that calls GitHub: the skeleton accepts an injected `fetch`
that Octokit will use. Exact versions are whatever is current at implementation, pinned by
`package-lock.json`.

**Storage**: Local PostgreSQL (`compose.yaml`, run with Podman; bound to 127.0.0.1) via Drizzle, versioned
migrations, `DATABASE_URL` from `.env` (gitignored; `.env.example` committed with placeholders).

**Package manager and container runtime**: npm (`package-lock.json`, `npm ci` in CI) and Podman with a
compose provider, both named in constitution 1.1.2 (amended 2026-12-10 on the developer's
direction).

**Testing**: Vitest (two projects: `unit` and `integration`), Playwright (e2e, axe via
`@axe-core/playwright`, visual snapshots, INP via `web-vitals`), Lighthouse CI (LCP, CLS, TBT),
Hallmark sloplint via `puppeteer-core` and Chrome.

**Target Platform**: Web, run locally; no hosted deployment. CI on GitHub Actions (`ubuntu-latest`;
Playwright jobs in the pinned Playwright container image).

**Project Type**: web-application (single Next.js project at the repository root)

**Performance Goals**: LCP < 2.5 s, CLS < 0.1, INP < 200 ms on the production build of `/`
(constitution VII; spec FR-016)

**Constraints**: No secrets needed to build, run or test (FR-004). The home page and every check
except `db:check` and the integration tests run with no database (FR-008a). The full test suite
passes offline (SC-005). Whole pipeline < 15 minutes (SC-009).

**Scale/Scope**: One page, one table, one module with zero operations, ten checks.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

- [x] **I. Spec first**: PASS. spec.md (clarified) and this plan.md exist before any code.
- [x] **II. Single UI foundation**: PASS. Tailwind CSS only is installed now. `shadcn init` is
  deferred because it writes CSS variables into the stylesheet, which would create a second set of
  raw values before `tokens.css` exists (conflicts with III). No component is sourced, so the 21st
  order is not exercised.
- [x] **III. Tokens**: PASS (nothing to violate yet). The home page is unstyled semantic HTML with
  no hex, font, size or spacing values. Creating `tokens.css` and `design.md` is Design foundation.
- [x] **IV. Hallmark gate**: PASS (planned). sloplint with `--render` runs in CI against `/`; zero
  FAIL; any REFLEX fixed or waived with a written reason; the wrapper fails if render did not run.
  See Risks for the stamp and waiver format.
- [x] **V. Hairline**: PASS. No figure is used.
- [x] **VI. Accessibility**: PASS (planned). axe at WCAG 2.2 AA on `/` in CI; visible
  `:focus-visible` is the browser default until tokens exist; the page has no animation.
- [x] **VII. Responsive and performance**: PASS with one justified deviation. Verified at
  375/768/1280px; LCP and CLS via Lighthouse CI; INP via Playwright (Complexity Tracking).
- [x] **VIII. Quality and testing**: PASS (planned). TS strict, lint and format in CI, unit +
  integration + Playwright e2e + visual regression at the three widths, and every user story maps
  to tests (see Test Map).
- [x] **IX. Agents and tooling**: PASS. `.mcp.json` and `.vscode/mcp.json` are unchanged and
  already in sync (21st only). No secrets are committed; `.gitignore` already excludes `.env*`
  except `.env.example`. 21st MCP is not used (no components). Tools used: Hallmark sloplint,
  Playwright, Lighthouse CI.
- [x] **X. Spec Kit integration**: PASS. spec.md has Experience & Feel (stated N/A); Safety &
  Permissions is stated N/A; this plan has a UI Plan; tasks.md will end the page with the gate
  tasks.
- [x] **XI. Human in the loop**: N/A. No write to GitHub or git.
- [x] **XII. Safe AI and git execution**: N/A. No Copilot CLI and no git operations by the app.
- [x] **XIII. Local-first data and credentials**: PASS (constitution 1.1.2 names Podman). Local PostgreSQL from a `compose.yaml` run with Podman and
  Drizzle with a documented schema ([data-model.md](./data-model.md)); versioned migrations only;
  `DATABASE_URL` from gitignored `.env`; `.env.example` has placeholders only; no GitHub or Copilot
  credentials exist yet. Resolves the 1.1.1 follow-ups (`.env.example`, schema docs).
- [x] **XIV. GitHub integration contracts**: PASS. One module owns all GitHub access; contract
  tests replay recorded fixtures; any other outbound request fails the test. Line-comment review
  and rate-limit handling arrive with the features that need them.

- [x] **Technology Stack (package manager, container runtime)**: PASS. npm and Podman are what constitution
  1.1.2 now says (amended 2026-12-10 on the developer's direction, replacing pnpm and Docker Compose);
  `package-lock.json` is the only lockfile.

*Post-design re-check*: unchanged; no new violation after Phase 1. One deviation is justified below.

*Re-check against constitution 1.2.0 (2026-12-10)*: unchanged. The amendment touches XII (repos
folder, worktree, quick checks) and XIII (classic PAT scopes, team rule sets deferred); this
feature runs no Copilot CLI or git and holds no GitHub credential, so XII stays N/A and XIII stays
PASS.

## UI Plan *(mandatory for any feature with UI)*

| Component / Page | Source (project / 21st / custom) | Tokens used | Hairline? |
|------------------|----------------------------------|-------------|-----------|
| Placeholder home page (`/`) | custom, semantic HTML only | none (tokens do not exist yet) | no |
| Root layout | custom, imports the Tailwind stylesheet | none | no |

**Tools & MCP servers used**: Hallmark sloplint (gate), Playwright, axe, Lighthouse CI. 21st MCP is
not used.

## Project Structure

### Documentation (this feature)

```text
specs/001-project-scaffold/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── commands.md          # every npm script and its pass/fail meaning
│   ├── ci-checks.md         # workflow jobs and the aggregate gate
│   └── github-transport.md  # module surface and fixture format
├── checklists/requirements.md
└── tasks.md                 # created by /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── layout.tsx
│   ├── page.tsx                  # the only page
│   └── globals.css               # Tailwind import; sloplint stamp and waivers (see Risks)
├── lib/
│   └── env.ts                    # Zod-parsed DATABASE_URL
└── server/
    ├── db/
    │   ├── client.ts             # Drizzle client; imported by nothing the page loads
    │   └── schema.ts             # app_meta baseline table
    └── github/
        ├── index.ts              # the single module entry; no operations
        └── transport.ts          # githubFetch: base URL, headers, injectable fetch

drizzle/                          # generated SQL migrations + journal
drizzle.config.ts

tests/
├── unit/                         # includes github contract tests and tooling guards
├── integration/                  # needs the database: migrations, baseline table, db:check
├── e2e/                          # home, no-other-pages, a11y, web-vitals INP, visual
├── fixtures/github/              # recorded responses + README (how to record)
└── support/                      # MSW server, fixture loader, offline guard

scripts/
├── db-check.ts                   # connectivity check with an actionable error
├── visual-update.mjs             # visual tests with --update-snapshots in the pinned image, via Podman
└── sloplint-gate.mjs             # runs sloplint against the prod server; fails if render did not run

compose.yaml                      # PostgreSQL 127.0.0.1 only, volume, healthcheck
.env.example                      # placeholders only
.npmrc                            # engine-strict=true
package-lock.json                 # the only lockfile
eslint.config.mjs  .prettierrc.json  tsconfig.json  next.config.ts
vitest.config.ts  playwright.config.ts  lighthouserc.json
.github/workflows/ci.yml          # jobs + aggregate "CI gate"
```

**Structure Decision**: One Next.js project at the repository root with a `src/` directory. The
constitution fixes a single Next.js app as both UI and local backend, so there is no separate
backend or workspace package. Server-only code lives under `src/server/` and is imported by no
client component, which is also what keeps the home page independent of the database (FR-008a).

## Test Map

| Story | Tests | Where |
|-------|-------|-------|
| 1. Run locally | builds; `/` renders; `/about` is 404; `engines` mismatch message | e2e, unit (tooling guard) |
| 2. Database | migrations apply twice with no change; baseline table exists; `db:check` error when down | integration |
| 3. GitHub skeleton | fixture replay; unrecorded request fails naming the fixture; real host blocked; no operations exported | unit |
| 4. Gates | each check runs on a PR; deliberate-violation PRs block merge (one-time, SC-004) | CI, manual acceptance |

## Risks and Open Items

- **sloplint on an unstyled page.** sloplint expects a Hallmark stamp as the first CSS line, then a
  critique line, then waivers within the first 40 lines. Floor gates cannot be waived. The first
  task runs sloplint on the bare scaffold; if a Floor gate fires because tokens or the stamp are
  missing, the fix is made in the scaffold CSS, not by weakening the gate. REFLEX results caused
  only by missing tokens are waived with a reason pointing to Design foundation (spec assumption).
- **Local machine gaps.** This machine has Node 24 (pinned: 22) and a stopped Podman machine, and no compose provider is installed (`podman compose` needs `podman-compose` or `docker-compose` on PATH). npm 11 ships with Node 24; Node 22 ships npm 10, which reads the same lockfile.
  The README documents `nvm use` (Node 22), `podman machine start`, and installing a provider with
  `uv tool install podman-compose`. Until Node 22 is active, `npm install` fails on the engine check, by design.
- **INP on a static page.** The placeholder has almost nothing to interact with, so the INP test is
  mainly a harness for later pages. The test performs real keyboard and pointer interactions and
  fails if the web-vitals observer reports nothing at all, so it cannot pass vacuously.
- **Branch protection is manual.** The repository owner enables "require status checks" for the
  `CI gate` job. The README gives the exact steps; the plan cannot automate it without a GitHub
  write, which the constitution (XI) keeps behind a user action.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| INP asserted by a Playwright `web-vitals` test instead of Lighthouse CI (constitution VII says "enforced with Lighthouse CI") | Lighthouse's default navigation mode does not report INP; TBT is only a proxy | Asserting TBT alone would not enforce the INP < 200 ms budget the spec requires. LCP and CLS still go through Lighthouse CI as the constitution says. |

Resolved by constitution 1.1.2 (2026-12-10): "npm instead of pnpm" and "Podman instead of Docker" were
recorded here as deviations and are now the constitution's own text, so they are no longer deviations.
