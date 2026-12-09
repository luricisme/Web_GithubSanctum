<!--
Sync Impact Report
Version change: 1.1.0 → 1.1.1 (PATCH, as requested: storage engine swapped from SQLite to
  PostgreSQL; no principle added or removed)
Modified principles: XIII. Local-First Data and Credentials (storage is a local PostgreSQL
  database via Docker Compose, Drizzle ORM, versioned migrations only; DATABASE_URL from the
  environment, `.env` gitignored, `.env.example` committed with a placeholder)
Modified sections: Technology Stack (Storage line: PostgreSQL via Docker Compose + Drizzle ORM)
Templates updated: .specify/templates/plan-template.md (Storage default; Constitution Check XIII)
Agent files updated: .claude/CLAUDE.md, .github/copilot-instructions.md (Stack line)
Follow-up TODOs (1.1.1):
  - Add `.env` to `.gitignore` and commit `.env.example` (placeholder DATABASE_URL only) in the
    first feature that adds storage.
  - Document the PostgreSQL schema (Drizzle schema + migrations) in that same feature.

--- History: 1.0.1 → 1.1.0 ---
Version change: 1.0.1 → 1.1.0 (MINOR: four new principles, product scope, expanded stack)
Modified principles: X. Integration with the Spec Kit Workflow (spec.md MUST include "Safety &
  Permissions" for features that write to GitHub or run Copilot CLI; plan.md Constitution Check
  covers XI–XIV)
Added principles: XI. Human in the Loop; XII. Safe AI and Git Execution; XIII. Local-First Data
  and Credentials; XIV. GitHub Integration Contracts
Added sections: Product Scope
Removed sections: none
Changed sections: Technology Stack (local backend, Octokit, typed ORM storage, Zod, Copilot CLI)
Templates updated: .specify/templates/plan-template.md (Constitution Check XI–XIV; stack
  defaults), .specify/templates/spec-template.md ("Safety & Permissions" section)
Templates unchanged: tasks-template.md
Agent files updated: .claude/CLAUDE.md, .github/copilot-instructions.md (non-negotiables XI–XIV,
  stack line)
Follow-up TODOs:
  - `package.json` "engines" MUST mirror Node 22 when the project is scaffolded (`.nvmrc` exists).
  - Pick the typed ORM (Drizzle or Prisma) in the first plan.md that adds storage. (Resolved in
    1.1.1: Drizzle.)
  - Document the GitHub scope list and the storage schema in the first feature that adds them.
-->
# GithubSanctum Constitution

This constitution binds every contributor and every AI agent working in this repository,
including Claude Code and GitHub Copilot. Every rule applies equally to both agents; neither
agent may rely on a tool-specific exemption.

## Product Scope

GithubSanctum is a local-first web app that manages the user's GitHub pull requests.

- **My PRs**: shows review comments, asks GitHub Copilot CLI to propose fixes, applies approved
  fixes, pushes them, and replies to or resolves the reviewer threads.
- **PRs awaiting my review**: shows changed files, runs a Copilot CLI review against
  repo-specific rule sets, lets the user select findings, and posts them as one GitHub review
  with line-level comments.
- **Rule sets**: team rules live in each repository (e.g. `.github/review-rules/*.md`,
  contributed via PR); personal rules are stored locally.

## Core Principles

### I. Spec First, Code Second
- MUST: No UI or logic is written without a corresponding `spec.md` and `plan.md`.
- MUST: All design decisions (color, typography, layout, motion) are recorded in `design.md`
  and the design tokens, not only in code.
- MUST: Requirement changes are made in spec/plan first; tasks are then regenerated and code
  is updated to match.
- Exception: bug fixes, dependency bumps, and chores that change no requirement or design
  decision MAY skip a new spec, but MUST reference the spec they relate to in the PR.

**Rationale**: Agents produce plausible code quickly; without a written contract, two agents
(or two sessions) drift apart. The spec is the shared source of intent.

### II. Single UI Foundation
- MUST: The UI foundation is Tailwind CSS + shadcn/ui. No additional UI libraries or styling
  systems (no MUI, Chakra, Bootstrap, Astryx, StyleX, or other CSS-in-JS).
- MUST: New components are sourced in this priority order: (1) existing project components →
  (2) search via 21st MCP → (3) build custom using project tokens.
- MUST: Components pulled from 21st are adapted to the project's design tokens (color, font,
  radius, spacing). No hardcoded colors or fonts from the original may remain.
- SHOULD: Each imported component lives in `components/ui` or `components/sections`, with a
  clear name and no duplicated copies.

**Rationale**: One styling system keeps the bundle small and the look coherent, and stops
agents from mixing idioms from different libraries.

### III. Design Tokens Are the Single Source of Truth
- MUST: Tokens (color, typography, spacing, radius, shadow, motion) live in a single
  `tokens.css` file declared at `:root` (plus a dark theme block). Tailwind's `@theme` and
  shadcn/ui's CSS variables (`--background`, `--foreground`, `--primary`, `--radius`, etc.)
  MUST map to these tokens; no second set of raw values may exist.
- MUST: No hardcoded hex colors, font families, font sizes, or spacing values in components;
  use tokens / the Tailwind theme only.
- MUST: Tokens are created in the "Design foundation" feature using Hallmark's build flow,
  then locked with Hallmark's "lock the system" step, which produces `design.md` at the
  repository root. After that, tokens and `design.md` may only be changed through a dedicated
  spec.

**Rationale**: A single token file makes restyling, theming and dark mode a one-place change
and makes violations greppable.

### IV. Aesthetic Gate with Hallmark
- MUST: Every new page/screen passes
  `node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render` before merge: zero FAIL
  results; every REFLEX result is fixed or waived with a written reason. This check runs in CI
  so it applies equally to both agents.
- SHOULD: Run `/hallmark audit <path>` on new pages and address its report before review.
- MUST: Avoid "AI slop" signatures: purple-to-blue gradients, cards inside cards, repetitive
  soulless card layouts, unintentional default fonts, emoji used as icons, excessive icon
  usage, invented metrics, testimonials, or logos.
- SHOULD: Use `/hallmark redesign <path>` when a page's structure is rated poorly, while
  preserving the content and information architecture defined in the spec.
- MUST: Hallmark MUST NOT alter tokens or `design.md` locked under Principle III.

**Rationale**: Generated UI converges on a recognizable generic look. An automated, CI-run gate
is the only check that binds both agents the same way.

### V. Illustration with Hairline
- MUST: Use Hairline (`hairline-create` / `hairline-adopt`) only for hero sections, empty
  states, onboarding, and error pages. Maximum one figure per screen.
- MUST: Hairline output (a self-contained HTML figure) is wrapped in a single project
  component (e.g. `components/illustrations/HairlineFigure`) rather than pasted into pages.
- MUST: Figures use colors from tokens, are lazy-loaded, and respect `prefers-reduced-motion`.
- SHOULD: Figures be meaningful to the content, not random decoration.

**Rationale**: Illustrations are high-impact and high-cost; restricting where they appear and
how they are embedded protects performance, consistency and accessibility.

### VI. Accessibility
- MUST: Meet WCAG 2.2 AA: color contrast, keyboard navigation, visible focus states
  (`:focus-visible`), form labels, image alt text.
- MUST: Every animation has a fallback when `prefers-reduced-motion` is enabled.
- SHOULD: Automated accessibility checks (axe via Playwright) run in CI on key pages.

**Rationale**: Accessibility is a baseline quality requirement, cheapest to meet when designed
in from the start.

### VII. Responsive Design and Performance
- MUST: Mobile-first design, verified at 375px, 768px, and 1280px.
- MUST: Performance budget on key pages: LCP < 2.5s, CLS < 0.1, INP < 200ms, enforced with
  Lighthouse CI.
- SHOULD: Never import an entire library when only one component is needed.

**Rationale**: Most traffic is mobile and speed drives retention; budgets enforced in CI stop
silent regressions.

### VIII. Quality and Testing
- MUST: TypeScript strict mode. Automated linting and formatting, enforced in CI.
- MUST: Logic has unit tests; primary user flows have end-to-end tests with Playwright.
- MUST: Key pages have visual regression tests using Playwright screenshot comparison at the
  three breakpoints in Principle VII.
- MUST: Every user story in the spec has verifiable acceptance criteria and corresponding
  tests.

**Rationale**: Tests are the objective check on agent-written code, independent of which agent
wrote it.

### IX. Agents and Tooling
- MUST: MCP servers are configured for both agents: `.mcp.json` (Claude Code) and
  `.vscode/mcp.json` (Copilot) declare the same servers with equivalent configuration, using
  each tool's own format.
- MUST: Agent instruction files (`.claude/CLAUDE.md` and `.github/copilot-instructions.md`)
  point to this constitution and MUST NOT contain rules that conflict with it. Third-party
  tools that inject instruction blocks into these files MUST have those blocks removed.
- MUST: Never commit secrets (API keys, tokens, OAuth credentials). MCP servers authenticate via
  OAuth (browser sign-in) where supported; otherwise via environment variables. `.env*`,
  `.claude/settings.local.json`, and other local-only files are listed in `.gitignore`.
- MUST: When using MCP, agents verify the real props and API of a component instead of
  guessing.
- SHOULD: `plan.md` names the specific tools and components that will be used.

**Rationale**: Both agents must see the same tools and the same rules, and secrets must never
leave the developer's machine.

### X. Integration with the Spec Kit Workflow
- `spec.md` MUST include an "Experience & Feel" section (audience, intended emotional tone,
  reference sites if any).
- `spec.md` MUST include a "Safety & Permissions" section for any feature that writes to GitHub
  or git, or runs Copilot CLI (see XI–XIV).
- `plan.md` MUST include a "UI Plan" section: component list, source (project / 21st /
  custom), token usage, and which pages use Hairline.
- `plan.md` Constitution Check MUST cover principles XI–XIV.
- `tasks.md` MUST end each page with tasks to run the Hallmark sloplint gate, check
  accessibility, and run visual regression tests.

**Rationale**: Putting these requirements into the Spec Kit artifacts makes the principles
actionable at each step instead of an afterthought.

### XI. Human in the Loop
- MUST: No write to GitHub or git (push, commit, review, comment, reply, resolve) happens
  without an explicit user action that first previews the exact content (diff, comment text,
  target file/line).
- MUST: AI output is always a proposal; nothing is auto-applied or auto-posted.
- MUST: Every write action is logged locally: what, where, when, and which AI proposal it came
  from.

**Rationale**: Writes to GitHub are public and hard to undo, and they carry the user's name. The
user, not the model, is accountable for them, and the log makes every one auditable.

### XII. Safe AI and Git Execution
- MUST: Copilot CLI runs non-interactively with an explicit allowlist of tools, a timeout, and
  its working directory confined to an isolated git worktree per PR; never the user's main
  checkout.
- MUST: Commands are spawned with argument arrays, never shell-interpolated strings. PR titles,
  comments, file paths and rule text are untrusted input and MUST be handled as
  prompt-injection-aware.
- MUST: Pushes go only to the PR's own head branch; never force-push, never push to the base
  branch.
- SHOULD: Copilot CLI output is requested in a structured format and validated with a schema
  (Zod) before it reaches the UI.

**Rationale**: Review comments and PR content are written by third parties and can carry
injected instructions or shell metacharacters. Confinement, allowlists and argument arrays limit
the damage to a throwaway worktree.

### XIII. Local-First Data and Credentials
- MUST: The app runs on the user's machine. GitHub tokens and Copilot credentials stay
  server-side in the local process and never reach the browser or the repository.
- MUST: Use least-privilege GitHub scopes and document each scope's purpose.
- MUST: Team rule sets are read from the repository. Personal rules and app state are stored in
  a local PostgreSQL database run via Docker Compose, accessed through Drizzle ORM, with a
  documented schema. Schema changes are made only through versioned migrations.
- MUST: `DATABASE_URL` comes from the environment (`.env`, gitignored). `.env.example` is
  committed with a placeholder value only, never real credentials.

**Rationale**: Credentials and personal review data have no reason to leave the machine, and a
documented minimal scope set keeps the blast radius of a leaked token small. Versioned
migrations make the local schema reproducible across machines and reviewable in PRs.

### XIV. GitHub Integration Contracts
- MUST: All GitHub access goes through one typed integration module (REST + GraphQL), with
  contract tests against recorded fixtures. End-to-end tests never hit the real GitHub API.
- MUST: Line comments are submitted as a single review, with path/line/side validated against
  the PR diff before sending.
- SHOULD: Rate limits and stale diffs (PR updated since analysis) are handled explicitly,
  prompting the user to re-run.

**Rationale**: One module keeps the API surface testable and replaceable. Validating positions
against the diff prevents rejected or misplaced comments, and fixtures keep tests deterministic.

## Technology Stack

TypeScript (strict) · Tailwind CSS v4 · shadcn/ui · pnpm · Playwright · Lighthouse CI.

- Framework: Next.js (App Router).
- Backend: Next.js route handlers / server actions as the local backend; no separate server
  and no hosted deployment.
- GitHub: Octokit (REST + GraphQL), wrapped by the single module in Principle XIV.
- Storage: local PostgreSQL via Docker Compose, accessed through Drizzle ORM; schema changes
  only via versioned migrations; `DATABASE_URL` from `.env` (gitignored), `.env.example`
  committed with a placeholder.
- Validation: Zod for all external input (request payloads, GitHub responses, Copilot CLI
  output).
- AI: GitHub Copilot CLI, run under Principle XII.
- Node: 22 LTS, pinned in `.nvmrc` and mirrored in `package.json` engines.
- Package manager MUST be pnpm; committing other lockfiles is not allowed.

## Governance

- This constitution supersedes `.claude/CLAUDE.md`, `.github/copilot-instructions.md`, and any
  skill or tool defaults; on conflict, the constitution wins.
- Amendments are made via pull request with a stated rationale.
- Versioning follows semver: MAJOR for removing or redefining principles, MINOR for adding
  principles or materially expanding guidance, PATCH for wording fixes.
- `plan.md` and code review MUST verify constitution compliance; any violation MUST be
  justified in the "Complexity Tracking" section of `plan.md`.

**Version**: 1.1.1 | **Ratified**: 2026-12-10 | **Last Amended**: 2026-12-10
