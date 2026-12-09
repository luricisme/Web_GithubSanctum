<!--
Sync Impact Report
Version change: 1.0.0 → 1.0.1 (PATCH: wording fixes and resolved placeholders)
Modified principles: IX. Agents and Tooling (secrets rule reworded: MCP servers authenticate
  via OAuth where supported, otherwise environment variables; scope widened from "API keys"
  to API keys, tokens and OAuth credentials)
Added principles: none
Added sections: none
Removed sections: none
Resolved placeholders: TODO(FRAMEWORK) → Next.js (App Router); TODO(NODE_VERSION) → Node 22 LTS
Templates updated: .specify/templates/plan-template.md (stack defaults: Node 22 LTS, Next.js
  (App Router); Principle IX checklist line matches the reworded secrets rule)
Templates unchanged: spec-template.md, tasks-template.md
Follow-up TODOs:
  - `package.json` "engines" MUST mirror Node 22 when the project is scaffolded (`.nvmrc` exists).
-->
# GithubSanctum Constitution

This constitution binds every contributor and every AI agent working in this repository,
including Claude Code and GitHub Copilot. Every rule applies equally to both agents; neither
agent may rely on a tool-specific exemption.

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
- `plan.md` MUST include a "UI Plan" section: component list, source (project / 21st /
  custom), token usage, and which pages use Hairline.
- `tasks.md` MUST end each page with tasks to run the Hallmark sloplint gate, check
  accessibility, and run visual regression tests.

**Rationale**: Putting these requirements into the Spec Kit artifacts makes the principles
actionable at each step instead of an afterthought.

## Technology Stack

TypeScript (strict) · Tailwind CSS v4 · shadcn/ui · pnpm · Playwright · Lighthouse CI.

- Framework: Next.js (App Router).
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

**Version**: 1.0.1 | **Ratified**: 2026-12-10 | **Last Amended**: 2026-12-10
