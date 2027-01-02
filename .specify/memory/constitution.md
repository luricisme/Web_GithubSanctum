<!--
Sync Impact Report
Version change: 2.0.0 → 2.1.0 (MINOR: expanded guidance in VIII)
Modified principles: VIII. Quality and Testing (while code is still changing, run only the tests the
  change affects; run the full suite once, when all the code is done).
Added sections: none
Removed sections: none
Source: user instruction of 2027-01-02 (a full run after every change costs too much time).
Updated with this amendment: .claude/CLAUDE.md and .github/copilot-instructions.md (Testing line).
Follow-up TODOs: none.
-->

<!--
Sync Impact Report (previous)
Version change: 1.5.0 → 2.0.0 (MAJOR: XIII is redefined; an app that conformed to 1.5.0, with keys in
  a gitignored env file and PostgreSQL in Podman, does not conform to 2.0.0)
Modified principles:
  - XIII. Local-First Data and Credentials: (a) the user types the GitHub, Jira and Zephyr keys into
    the app, on first start or in Setup; a key passes through the window once, on its way in, and is
    never sent back to it; (b) keys are stored encrypted for the signed-in Windows account, outside
    the database, and are never saved unencrypted; (c) the database is PostgreSQL embedded in the
    app, with its files in a data folder the user chooses when installing (default: in their Windows
    profile), instead of a Podman container; (d) the
    env file and the `compose.yaml` database remain for development and CI only; (e) new rules for
    the desktop window (no system access for page content, app pages only, links open outside).
Modified sections: Product Scope (Windows desktop app instead of web app); Technology Stack (desktop
  shell, storage, Node of the packaged app).
Added sections: none
Removed sections: none
Bump rationale: "never reach the browser" and "read from a gitignored env file" are replaced, not
  expanded, so this is a redefinition. The two GitHub scopes, the read-only Jira/Zephyr rule and the
  scrubbed child environments are unchanged.
Source: user decision of 2026-12-31, docs/product.md D26, feature 014 Desktop app.
Templates and agent files updated with this amendment:
  - .specify/templates/plan-template.md (Storage, Target Platform, Constitution Check XIII).
  - .claude/CLAUDE.md and .github/copilot-instructions.md (Local-first credentials and Stack lines).
Follow-up TODOs: none. Feature 014 brought README.md, .env.example and the code in line; release v0.1.0
  was made under the 1.5.0 rules.
-->

<!--
Sync Impact Report (previous)
Version change: 1.4.0 → 1.5.0 (MINOR: expanded guidance in XIII and XIV; no principle added, removed
  or renamed)
Modified principles:
  - XIII. Local-First Data and Credentials: the app may also hold read-only Jira and Zephyr
    credentials (feature 011, D24), read by the server from the gitignored env file, never sent to
    the browser, database, logs or any child process, and scrubbed from every child environment.
    The rationale no longer says the app holds one secret.
  - XIV. GitHub Integration Contracts: Jira and Zephyr access goes through its own single typed
    module with fixture contract tests; end-to-end tests never call real Jira.
Added sections: none
Removed sections: none
Bump rationale: new MUSTs for a second set of credentials and a second integration module expand
  existing guidance; nothing was removed or weakened.
Source: docs/product.md D24, feature 011 Linked issues.
Templates needing follow-up: none outstanding. Updated with this amendment:
  - .specify/templates/plan-template.md (XIII and XIV Constitution Check items).
  - .claude/CLAUDE.md and .github/copilot-instructions.md (Local-first credentials and GitHub
    contracts lines, identical in both files).
Follow-up TODOs: none.
-->

<!--
Sync Impact Report (previous)
Version change: 1.3.0 → 1.4.0 (MINOR: materially expanded guidance in XII, XIII and XV; no principle
  added, removed or renamed)
Modified principles:
  - XII. Safe AI and Git Execution: (a) the worktree is never trusted for Copilot's own
    configuration (repository instructions, hooks, MCP servers, skills) and trust or allow-all
    flags are never passed; (b) narrow exception to the working-directory rule: a command that
    reads no repository content (listing models with `copilot --acp`) may use an empty temporary
    folder; (c) one resolved absolute Copilot CLI executable, its path and version recorded with
    every run, no shell fallback for a wrapper-only install.
  - XIII. Local-First Data and Credentials: the environment of every child process is scrubbed of
    the GitHub token variables and of Copilot's own credential variables (`COPILOT_GITHUB_TOKEN`,
    the custom-provider key and token variables), because Copilot prefers them over its sign-in.
  - XV. Test Data Isolation: rule 3 is scoped to testing, probing and demonstration; ordinary
    development work on this project's own repository (branches, commits, pushes, pull requests,
    merged only by the user) is allowed when the user asks for it.
Added sections: none
Removed sections: none
Bump rationale: new MUSTs and one narrow exception expand existing guidance, so MINOR. No rule was
  removed and no earlier requirement became weaker for the user's checkout or credentials.
Source: Feature 005 spike, specs/005-copilot-cli-spike/decision-record.md, Findings 1, 2, 5, 6 and
  12, accepted by the user on 2026-12-13.
Templates needing follow-up: none outstanding. Updated with this amendment:
  - .specify/templates/plan-template.md (XII, XIII and XV Constitution Check items).
  - .claude/CLAUDE.md and .github/copilot-instructions.md (Safe execution, Local-first
    credentials and Test data isolation lines, identical in both files).
Applies from 1.4.0 on; feature 005 already conforms (its code, tests and decision record).
Follow-up TODOs: none.

--- History: 1.2.0 → 1.3.0 ---
Version change: 1.2.0 → 1.3.0 (MINOR: new principle XV; no principle removed or renamed)
Modified principles:
  - X. Integration with the Spec Kit Workflow: the plan.md Constitution Check now covers XI–XV
    (was XI–XIV) and the "Safety & Permissions" pointer reads XI–XV.
Added principles:
  - XV. Test Data Isolation: live tests, proofs, probes and agent experiments use only the
    designated draft test repository (recorded in docs/test-repository.md once it exists; until
    then no live GitHub test runs); automated tests use fixtures and local repositories only;
    agents never use the user's token on real inbox, PR or repository data for testing, debugging
    or demonstration. Running the finished app on real PRs is normal use and is not restricted.
Added sections: none
Removed sections: none
Bump rationale: a new binding principle is added, so MINOR. It narrows how development and agents
  may use the token and adds no new product behaviour.
Source: user instruction of 2026-12-12 ("test only on the draft repository, never touch real data
  fetched through my GitHub token").
Templates needing follow-up (not modified by this command):
  - .specify/templates/plan-template.md: add an XV item to the Constitution Check and change
    "XI–XIV" to "XI–XV".
  - .claude/CLAUDE.md and .github/copilot-instructions.md: add a one-line non-negotiable for XV.
  - specs/005-copilot-cli-spike (T027, T065, quickstart prerequisites): already use a scratch
    repository; name the draft test repository there once it is known.
Applies from 1.3.0 on; probes recorded by earlier features are not reopened.
Follow-up TODOs (1.3.0):
  - Create docs/test-repository.md with the draft repository's owner/name when it exists on
    GitHub (the local project is C:\Luong\Code\TestSomething\TestPR; not yet pushed).

--- History: 1.1.2 → 1.2.0 ---
Version change: 1.1.2 → 1.2.0 (MINOR: materially changed guidance in XII and XIII and in Product
  Scope; no principle added, removed or renamed)
Modified principles:
  - XII. Safe AI and Git Execution: AI runs use a detached per-PR git worktree created from the
    user's clone in a configured repos folder (found by remote URL, cloned there if missing);
    the user's own checkout is never touched; push is `HEAD:<branch>` to the PR head branch only;
    project commands (quick checks) run only on an explicit user action; the user may open the
    worktree in their editor, and manual edits go through the same preview and confirm.
  - XIII. Local-First Data and Credentials: GitHub API uses a classic PAT limited to `repo` and
    `read:org` (purpose of each documented; classic over fine-grained is a recorded decision);
    the token lives only in a gitignored env file read by the server, never in the database;
    git and Copilot CLI use their own existing sign-ins and never receive a token from the app;
    team rule sets read from repositories are deferred beyond v1.
Modified sections: Product Scope (fixes pushed after approval; review kept as a local draft and
  posted as one review; team rule sets deferred; pointer to docs/product.md)
Added sections: none
Removed sections: none
Bump rationale: removing the v1 requirement to read team rule sets is a scope deferral, not the
  removal or redefinition of a principle, so MINOR rather than MAJOR.
Source: docs/product.md decisions D1, D2, D10, D12 (2026-12-10).
Templates needing review (not modified by this command): .specify/templates/plan-template.md
  (Constitution Check XIII still says "team rules read from the repo"; XII could name the repos
  folder and on-request quick checks).
Agent files: .claude/CLAUDE.md and .github/copilot-instructions.md one-line summaries of XII and
  XIII remain accurate; no change required.
Follow-up TODOs (1.2.0):
  - Feature 003 documents the two token scopes and the env variable name in `.env.example`
    (placeholder only).
  - Feature 005 (Copilot CLI spike) proves the detached worktree + `push HEAD:<branch>` flow on
    Windows.

--- History: 1.1.1 → 1.1.2 ---
Version change: 1.1.1 → 1.1.2 (PATCH, as requested: package manager pnpm → npm, container runtime
  Docker → Podman; no principle added or removed)
Modified principles: XIII. Local-First Data and Credentials (the local PostgreSQL database runs from
  a runtime-neutral `compose.yaml` with Podman via `podman compose`, not Docker Compose)
Modified sections: Technology Stack (package manager line: pnpm → npm, `package-lock.json` is the
  only lockfile; Storage line: Podman instead of Docker Compose)
Rationale: the developer's machine has Podman and npm, not Docker and pnpm (decision 2026-12-10).
Templates updated: .specify/templates/plan-template.md (Primary Dependencies, Storage, Constitution
  Check XIII)
Agent files updated: .claude/CLAUDE.md, .github/copilot-instructions.md (Stack line)
Dependent artifacts: specs/001-project-scaffold/plan.md (Constitution Check and Complexity Tracking
  now record npm and Podman as resolved by this amendment)
Follow-up TODOs (1.1.2):
  - `package.json` "engines" and `.npmrc` (`engine-strict=true`) land with the scaffold
    (Feature 001); `package-lock.json` is then the only tracked lockfile.
  - Podman needs its machine running and a compose provider (e.g. `podman-compose`) on PATH; the
    Feature 001 README documents both.

--- History: 1.1.0 → 1.1.1 ---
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

GithubSanctum is a local-first Windows desktop app that manages the user's GitHub pull requests.

- **My PRs**: shows review comments, asks GitHub Copilot CLI to propose fixes, applies the fixes
  the user approves, pushes them to the PR's head branch, and replies to or resolves the
  reviewer threads.
- **PRs awaiting my review**: shows the PR, runs a Copilot CLI review against the user's rule
  sets, keeps the findings in a local draft the user edits, and posts that draft as one GitHub
  review with line-level comments.
- **Rule sets**: each user's personal rule sets, stored locally. Team rule sets stored in
  repositories are deferred beyond v1.

Product behaviour, flows and decisions are described in `docs/product.md`; this constitution
holds the engineering rules every feature must follow.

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
- MUST: While code is still changing, run only the tests the change affects (the related files or
  specs, and the per-page checks of Principle X for that page only). The full suite runs once, when
  all the code of the task or feature is done, before it is handed over or merged. If that run fails,
  rerun the failing tests while fixing, then run the full suite once more.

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
  or git, or runs Copilot CLI (see XI–XV).
- `plan.md` MUST include a "UI Plan" section: component list, source (project / 21st /
  custom), token usage, and which pages use Hairline.
- `plan.md` Constitution Check MUST cover principles XI–XV.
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
- MUST: Code for AI runs comes from the user's configured repos folder: the app finds the
  repository there by its remote URL, or clones it there if missing.
- MUST: Copilot CLI runs non-interactively with an explicit allowlist of tools, a timeout, and
  its working directory confined to a detached git worktree per PR, created from that clone.
  It never runs in the user's own checkout, whose branch and uncommitted changes are never
  touched. Narrow exception: a command that reads no repository content, such as listing the
  models Copilot offers (`copilot --acp`), may run in an empty temporary folder, with the same
  safety flags and no repository content.
- MUST: The worktree is never trusted for Copilot's own configuration (repository instructions,
  hooks, MCP servers, skills): repository-provided instructions are not loaded, and trust and
  allow-all flags (for example `--trust-folder`, `--yolo`, `--allow-all*`) are never passed.
- MUST: The integration starts one resolved absolute Copilot CLI executable and records its path
  and version with every run. It never falls back to a shell for a wrapper-only install
  (`copilot.cmd`); it reports that instead.
- MUST: Commands are spawned with argument arrays, never shell-interpolated strings. PR titles,
  comments, file paths and rule text are untrusted input and MUST be handled as
  prompt-injection-aware.
- MUST: Pushes go only to the PR's own head branch (`HEAD:<branch>` from the worktree); never
  force-push, never push to the base branch. A rejected push is reported to the user and never
  retried with force.
- MUST: Project commands in the worktree (quick checks such as lint or test) run only when the
  user explicitly starts them, under the same timeout and argument-array rules.
- MAY: The user may open the worktree in their own editor; manual edits made there go through
  the same preview and confirm as AI changes (Principle XI).
- SHOULD: Copilot CLI output is requested in a structured format and validated with a schema
  (Zod) before it reaches the UI.

**Rationale**: Review comments and PR content are written by third parties and can carry
injected instructions or shell metacharacters, and a repository's own Copilot configuration is
written by those same third parties. Confinement, allowlists, argument arrays and distrust of the
worktree's configuration limit the damage to a throwaway worktree, and keeping AI work out of the
user's own checkout means a run can never cost the user uncommitted work. One recorded executable
makes a run reproducible and stops a shell from re-interpreting its arguments.

### XIII. Local-First Data and Credentials
- MUST: The app runs on the user's machine. The keys it holds (GitHub, Jira, Zephyr) stay in the
  app's own local processes and never reach the database, a backup, a log, a command line or the
  repository. The app never holds a Copilot credential.
- MUST: The user enters, replaces and removes these keys in the app (on first start and in Setup).
  A key passes through the window once, on its way in. No page, response or message ever carries a
  saved key back, in full or in part; the window shows only whether one is saved and what it
  connects to.
- MUST: Saved keys are encrypted with the operating system's protection for the signed-in user
  account. When that protection is not available the app refuses to save and says so; it never
  falls back to storing a key unencrypted.
- MUST: GitHub API access uses a classic personal access token limited to two scopes: `repo`
  (read pull requests, post reviews and replies, resolve threads) and `read:org` (see review
  requests sent to the user's teams). No other scope is added without amending this list. Classic
  rather than fine-grained is a recorded product decision (D1 in `docs/product.md`); these two
  scopes are the least privilege a classic token allows for the product.
- MUST: git clone, fetch and push use the machine's existing git credentials (e.g. `gh` as
  credential helper), and Copilot CLI uses its own sign-in. The app never passes a token to
  either CLI. The environment of every child process (git, Copilot CLI, any command) is scrubbed
  of the GitHub token variables (`GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`) and of
  Copilot's own credential variables (`COPILOT_GITHUB_TOKEN` and the custom-provider variables
  such as `COPILOT_PROVIDER_API_KEY` and `COPILOT_PROVIDER_BEARER_TOKEN`), because Copilot prefers
  them over its own sign-in and a child would otherwise run on the app's token.
- MUST: Jira and Zephyr access (feature 011) uses read-only credentials, held under the same rules
  as the GitHub token, and every child process gets an environment scrubbed of them. Only a
  read-only account or token is used; the app never writes to Jira or Zephyr.
- MUST: Personal rules and app state are stored in a PostgreSQL database embedded in the app, which
  the app starts and stops itself, accessed through Drizzle ORM, with a documented schema. The
  user installs no database or container software. Whether it is the PostgreSQL server or an
  in-process build of it is recorded in the plan.md of the feature that adds it. Team rule sets
  read from repositories are deferred beyond v1; adding them requires amending this principle.
- MUST: The database files, backups, logs and saved keys live in one data folder, chosen by the user
  when installing, by default in their own profile. It is outside the installation folder and
  outside any repository, so an update or a reinstall never removes it, and only the user's account
  can open it. When the folder is missing the app says so and never starts with an empty one. The database accepts connections from this machine only, with a password generated
  per installation when it listens on a port.
- MUST: Schema changes are made only through versioned migrations. The app takes a backup before it
  migrates existing data, and does not migrate when that backup fails.
- MUST: The desktop window gives page content no access to the operating system, loads only the app's
  own local pages, and opens every other link in the user's default browser.
- MUST: For development and CI only, keys and `DATABASE_URL` may come from a gitignored `.env`, and
  the database may run from `compose.yaml`. An installed app never reads a `.env` file.
  `.env.example` is committed with placeholder values only, never real credentials.

**Rationale**: Credentials and personal review data have no reason to leave the machine, and a
fixed, documented scope list keeps the blast radius of a leaked token as small as a classic token
allows. People who install the app cannot be asked to edit an env file or run a container, so the
app takes the keys itself; accepting a key but never showing it again keeps the window from becoming
a way to read it. Encryption for the account protects a copied file or another account on the
machine, not against software already running as the user. Reusing the machine's own git and Copilot
sign-ins keeps the secrets the app holds to the GitHub token and the read-only Jira and Zephyr
values; a child process that inherited any of them would break that rule. Versioned migrations with
a backup first make an update safe on a machine nobody else can repair.

### XIV. GitHub Integration Contracts
- MUST: All GitHub access goes through one typed integration module (REST + GraphQL), with
  contract tests against recorded fixtures. End-to-end tests never hit the real GitHub API.
- MUST: Line comments are submitted as a single review, with path/line/side validated against
  the PR diff before sending.
- MUST: Jira and Zephyr access goes through its own single typed integration module, with
  contract tests against hand-written fixtures. End-to-end tests never call real Jira or Zephyr.
- SHOULD: Rate limits and stale diffs (PR updated since analysis) are handled explicitly,
  prompting the user to re-run.

**Rationale**: One module keeps the API surface testable and replaceable. Validating positions
against the diff prevents rejected or misplaced comments, and fixtures keep tests deterministic.

### XV. Test Data Isolation
- MUST: Every manual test, proof, probe, spike or agent-run experiment that reads or writes GitHub,
  or runs git or Copilot CLI against a remote, uses only the **designated draft test repository**:
  a repository the user owns and created for testing, whose owner and name are recorded in
  `docs/test-repository.md`. Until that file exists, no live GitHub test runs. Repositories, pull
  requests, comments and reviews reached through the user's real GitHub token are never used.
- MUST: Automated tests (unit, contract, integration, end-to-end) use recorded or hand-written
  fixtures and local temporary repositories or bare remotes only, never the real GitHub API
  (this restates and strengthens Principle XIV).
- MUST: Agents (Claude Code, Copilot) never use the user's token to read real inbox, pull request
  or repository data for testing, debugging, probing or demonstration, and never push, comment,
  review, reply or resolve anywhere except the draft test repository when doing so for testing,
  probing or demonstration, and then only on an explicit user action (Principle XI).
- MUST: This principle binds testing, probing, demonstration and agents' use of the token. It does
  not restrict the user's own use of the finished app on their real pull requests, which is normal
  product use, nor ordinary development work on this project's own repository (branches, commits,
  pushes and pull requests of the project, merged only by the user), which is allowed when the user
  asks for it.
- SHOULD: Fixtures and evidence files contain no real repository names, pull request text or
  account names taken from the user's real data.

**Rationale**: Real pull requests carry the user's name and teammates' work. A test, a probe or an
agent must not be able to leak or alter them, so every live check runs against a repository that
exists only for that purpose and whose loss costs nothing.

## Technology Stack

TypeScript (strict) · Tailwind CSS v4 · shadcn/ui · npm · Playwright · Lighthouse CI.

- Framework: Next.js (App Router).
- Desktop shell: Electron, packaged as one Windows installer (Principle XIII).
- Backend: Next.js route handlers / server actions as the local backend; no separate server
  and no hosted deployment.
- GitHub: Octokit (REST + GraphQL), wrapped by the single module in Principle XIV.
- Storage: PostgreSQL embedded in the app, files in the user's data folder, accessed through
  Drizzle ORM; schema changes only via versioned migrations. Development and CI may use the
  `compose.yaml` database (`podman compose`) with `DATABASE_URL` from `.env` (gitignored),
  `.env.example` committed with a placeholder.
- Validation: Zod for all external input (request payloads, GitHub responses, Copilot CLI
  output).
- AI: GitHub Copilot CLI, run under Principle XII.
- Node: 22 LTS, pinned in `.nvmrc` and mirrored in `package.json` engines (development and CI). The
  packaged app runs on the Node built into its Electron version.
- Package manager MUST be npm; `package-lock.json` is the only lockfile, and committing other
  lockfiles (`pnpm-lock.yaml`, `yarn.lock`) is not allowed.

## Governance

- This constitution supersedes `.claude/CLAUDE.md`, `.github/copilot-instructions.md`, and any
  skill or tool defaults; on conflict, the constitution wins.
- Amendments are made via pull request with a stated rationale.
- Versioning follows semver: MAJOR for removing or redefining principles, MINOR for adding
  principles or materially expanding guidance, PATCH for wording fixes.
- `plan.md` and code review MUST verify constitution compliance; any violation MUST be
  justified in the "Complexity Tracking" section of `plan.md`.

**Version**: 2.1.0 | **Ratified**: 2026-12-10 | **Last Amended**: 2027-01-02
