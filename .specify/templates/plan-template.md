# Implementation Plan: [FEATURE]

**Branch**: `[###-feature-name]` | **Date**: [DATE] | **Spec**: [link]

**Input**: Feature specification from `/specs/[###-feature-name]/spec.md`

**Note**: This template is filled in by the `/speckit-plan` command; its definition describes the execution workflow.

## Summary

[Extract from feature spec: primary requirement + technical approach from research]

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: TypeScript (strict), Node 22 LTS (pinned in `.nvmrc`)

**Primary Dependencies**: Next.js (App Router; route handlers / server actions as the local backend), Tailwind CSS v4, shadcn/ui, Octokit, Zod, npm

**Storage**: PostgreSQL embedded in the app, files in the user's data folder, via Drizzle ORM, versioned migrations (development and CI: `compose.yaml`, `DATABASE_URL` from `.env`); or N/A

**Testing**: Unit tests (e.g., Vitest), Playwright (e2e, axe, visual regression), Lighthouse CI

**Target Platform**: Windows desktop app (Electron) showing local web pages (375 / 768 / 1280px)

**Project Type**: web-application

**Performance Goals**: LCP < 2.5s, CLS < 0.1, INP < 200ms (constitution VII)

**Constraints**: [domain-specific, e.g., <200ms p95, <100MB memory, offline-capable or NEEDS CLARIFICATION]

**Scale/Scope**: [domain-specific, e.g., 10k users, 1M LOC, 50 screens or NEEDS CLARIFICATION]

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Source: `.specify/memory/constitution.md`. Mark each item PASS / FAIL / N/A. Any FAIL MUST be
justified in Complexity Tracking below.

- [ ] **I. Spec first**: spec.md and plan.md exist for this work; design decisions are recorded in
  design.md/tokens; chores/bug fixes cite the related spec.
- [ ] **II. Single UI foundation**: only Tailwind CSS + shadcn/ui; component sourcing order
  (project → 21st → custom) followed; 21st components adapted to tokens.
- [ ] **III. Tokens**: all values come from `tokens.css`; no hardcoded hex, fonts, sizes or
  spacing; tokens/design.md untouched unless this is the dedicated spec that changes them.
- [ ] **IV. Hallmark gate**: sloplint (`--render`) planned for every new page, zero FAIL; no
  AI-slop signatures; `/hallmark audit` planned.
- [ ] **V. Hairline**: used only on hero / empty / onboarding / error screens, max one figure per
  screen, via the single wrapper component, token colors, lazy-loaded, reduced-motion safe.
- [ ] **VI. Accessibility**: WCAG 2.2 AA, `:focus-visible`, labels, alt text, reduced-motion
  fallbacks; axe checks planned for key pages.
- [ ] **VII. Responsive & performance**: mobile-first, verified at 375/768/1280px; LCP < 2.5s,
  CLS < 0.1, INP < 200ms via Lighthouse CI; no whole-library imports.
- [ ] **VIII. Quality & testing**: TS strict, lint/format in CI, unit + Playwright e2e +
  visual-regression tests; every user story has acceptance criteria and tests.
- [ ] **IX. Agents & tooling**: `.mcp.json` and `.vscode/mcp.json` stay in sync; no secrets
  (API keys, tokens, OAuth credentials) committed; MCP auth via OAuth where supported, otherwise
  env vars; local-only files in `.gitignore`; component props/APIs verified via MCP, not
  guessed; tools named in this plan.
- [ ] **X. Spec Kit integration**: spec.md has "Experience & Feel" (and "Safety & Permissions"
  if the feature writes to GitHub/git or runs Copilot CLI); this plan has "UI Plan"; tasks.md
  will end each page with the quality-gate tasks.
- [ ] **XI. Human in the loop** *(N/A if no GitHub/git writes)*: every write (push, commit,
  review, comment, reply, resolve) is behind an explicit user action with a preview of the exact
  content; AI output is proposal-only; every write is logged locally (what, where, when,
  source proposal).
- [ ] **XII. Safe AI & git execution** *(N/A if no Copilot CLI or git)*: Copilot CLI is
  non-interactive with a tool allowlist, timeout, and a detached per-PR worktree created from the
  repos-folder clone, never the user's own checkout; commands use argument arrays; PR titles,
  comments, paths and rule text treated as untrusted; pushes only `HEAD:<branch>` to the PR head
  branch, never force, never to base; quick checks only on user action; the worktree's own Copilot
  configuration is never trusted and no trust or allow-all flag is passed; one resolved absolute
  Copilot executable, path and version recorded, no shell fallback (the model list may use an empty
  temporary folder); output schema-validated (SHOULD).
- [ ] **XIII. Local-first data & credentials**: keys are entered in the app, saved encrypted for the
  Windows account, never sent back to the window and never in the database, backups, logs or the
  repo; GitHub API via a classic PAT limited to `repo` +
  `read:org`, each scope's purpose documented; git and Copilot CLI use their own sign-ins and get
  no token from the app; personal rules/app state in the embedded PostgreSQL (files in the user's
  data folder) via Drizzle with a documented schema, changed only through versioned migrations
  after a backup; window content has no operating-system access; `.env` and `compose.yaml` used only
  in development and CI, `.env.example` with placeholders; child-process environments scrubbed of GitHub and
  Copilot credential variables; Jira/Zephyr credentials (if used) are read-only and
  scrubbed from child environments.
- [ ] **XIV. GitHub integration contracts** *(N/A if no GitHub access)*: all GitHub access
  through the single typed module; contract tests on recorded fixtures; e2e never hits real
  GitHub; line comments sent as one review with path/line/side validated against the diff; rate
  limits and stale diffs handled (SHOULD); Jira/Zephyr (if used) through their own single typed
  module with fixture contract tests and no real Jira in e2e.
- [ ] **XV. Test data isolation**: live tests, proofs, probes and agent experiments use only the
  draft test repository in `docs/test-repository.md`; automated tests use recorded fixtures and
  local temporary repositories, never the real GitHub API or real data reached through the user's
  token; for testing, probing or demonstration agents push, comment, review, reply or resolve only
  there and only on an explicit user action (ordinary development pushes and pull requests of this
  project are allowed when the user asks); fixtures and evidence hold no real repository names, PR text or account names (SHOULD).

## UI Plan *(mandatory for any feature with UI)*

| Component / Page | Source (project / 21st / custom) | Tokens used | Hairline? |
|------------------|----------------------------------|-------------|-----------|
| [e.g., HeroSection] | [21st #id, adapted] | [--primary, --radius, font-display] | [yes / no] |

**Tools & MCP servers used**: [e.g., 21st MCP, Hallmark, Playwright]

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)
<!--
  ACTION REQUIRED: Replace the placeholder tree below with the concrete layout
  for this feature. Delete unused options and expand the chosen structure with
  real paths (e.g., apps/admin, packages/something). The delivered plan must
  not include Option labels.
-->

```text
# [REMOVE IF UNUSED] Option 1: Single project (DEFAULT)
src/
├── models/
├── services/
├── cli/
└── lib/

tests/
├── contract/
├── integration/
└── unit/

# [REMOVE IF UNUSED] Option 2: Web application (when "frontend" + "backend" detected)
backend/
├── src/
│   ├── models/
│   ├── services/
│   └── api/
└── tests/

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
└── tests/

# [REMOVE IF UNUSED] Option 3: Mobile + API (when "iOS/Android" detected)
api/
└── [same as backend above]

ios/ or android/
└── [platform-specific structure: feature modules, UI flows, platform tests]
```

**Structure Decision**: [Document the selected structure and reference the real
directories captured above]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| [e.g., 4th project] | [current need] | [why 3 projects insufficient] |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient] |
