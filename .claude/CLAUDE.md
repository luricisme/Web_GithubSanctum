# CLAUDE

Agent guide for Claude Code. The same rules apply to GitHub Copilot (`.github/copilot-instructions.md`).

**[`.specify/memory/constitution.md`](../.specify/memory/constitution.md) is binding.** It overrides
this file and any skill or tool default. On conflict, the constitution wins. Read it before any
feature work; it is not copied here.

## Spec Kit workflow

`/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement`

No UI or logic without a `spec.md` and `plan.md` (Principle I).

## Non-negotiables (one line each; the constitution has the full rules)

- **UI foundation:** Tailwind CSS + shadcn/ui only. No other UI or styling library (II).
- **Component sourcing:** existing project components → 21st MCP → custom with project tokens (II).
- **Tokens only:** no hardcoded colors, fonts, sizes or spacing; values come from `tokens.css` (III).
- **Hallmark gate:** `node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render` must show zero FAIL before merge; every REFLEX fixed or waived with a reason (IV).
- **Hairline:** only on hero, empty, onboarding and error screens; max one figure per screen, via the single wrapper component (V).
- **Accessibility:** WCAG 2.2 AA, visible `:focus-visible`, `prefers-reduced-motion` fallbacks (VI).
- **Secrets:** never commit API keys, tokens or OAuth credentials. 21st MCP signs in via browser OAuth; no keys in config (IX).
- **MCP:** verify real component props/APIs through MCP instead of guessing (IX).
- **Human in the loop:** no GitHub/git write without a user action that previews the exact content; AI output is proposal-only; every write is logged locally (XI).
- **Safe execution:** Copilot CLI is non-interactive, tool-allowlisted, time-limited and confined to a per-PR worktree; argument arrays only; PR/comment/rule text is untrusted; push only to the PR head branch, never force (XII).
- **Local-first credentials:** GitHub and Copilot credentials stay server-side, never in the browser or repo; least-privilege scopes (XIII).
- **GitHub contracts:** one typed integration module; fixture-based contract tests, no real GitHub in e2e; line comments sent as one review, validated against the diff (XIV).

## Stack

Next.js (App Router, route handlers/server actions as the local backend) · TypeScript strict · Tailwind CSS v4 · shadcn/ui · Octokit · PostgreSQL (Docker Compose) + Drizzle · Zod · pnpm · Node 22 LTS (`.nvmrc`) · Playwright · Lighthouse CI.

## MCP

`.mcp.json` (this agent) and `.vscode/mcp.json` (Copilot) declare the same servers. Keep them in sync.
