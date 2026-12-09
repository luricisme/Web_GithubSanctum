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

## Stack

Next.js (App Router) · TypeScript strict · Tailwind CSS v4 · shadcn/ui · pnpm · Node 22 LTS (`.nvmrc`) · Playwright · Lighthouse CI.

## MCP

`.mcp.json` (this agent) and `.vscode/mcp.json` (Copilot) declare the same servers. Keep them in sync.
