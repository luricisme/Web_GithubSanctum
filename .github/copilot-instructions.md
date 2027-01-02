# Copilot Instructions

Agent guide for GitHub Copilot. The same rules apply to Claude Code (`.claude/CLAUDE.md`).

**[`.specify/memory/constitution.md`](../.specify/memory/constitution.md) is binding.** It overrides
this file and any tool default. On conflict, the constitution wins. Read it before any feature
work; it is not copied here.

**Product context:** [`docs/product.md`](../docs/product.md). Every `/speckit-specify` must stay consistent with it; start each spec with "Feature NNN from docs/product.md: …".

## Spec Kit workflow

`/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement`

No UI or logic without a `spec.md` and `plan.md` (Principle I).

## Non-negotiables (one line each; the constitution has the full rules)

- **UI foundation:** Tailwind CSS + shadcn/ui only. No other UI or styling library (II).
- **Component sourcing:** existing project components → 21st MCP → custom with project tokens (II).
- **Tokens only:** no hardcoded colors, fonts, sizes or spacing; values come from `tokens.css` (III).
- **Hallmark gate:** `node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render` must show zero FAIL before merge; every REFLEX fixed or waived with a reason (IV).
- **Hairline:** only on hero, empty, onboarding and error screens; max one figure per screen, via the single wrapper component (V).
- **Testing:** while code is still changing, run only the affected tests; run the full suite once, when all the code is done (VIII).
- **Accessibility:** WCAG 2.2 AA, visible `:focus-visible`, `prefers-reduced-motion` fallbacks (VI).
- **Secrets:** never commit API keys, tokens or OAuth credentials. 21st MCP signs in via browser OAuth; no keys in config (IX).
- **MCP:** verify real component props/APIs through MCP instead of guessing (IX).
- **Human in the loop:** no GitHub/git write without a user action that previews the exact content; AI output is proposal-only; every write is logged locally (XI).
- **Safe execution:** Copilot CLI is non-interactive, tool-allowlisted, time-limited and confined to a detached per-PR worktree from the repos-folder clone, never the user's own checkout (only a no-repository command such as listing models may use an empty temp folder); the worktree's own Copilot config is never trusted and no trust or allow-all flag is passed; one resolved absolute `copilot` path, recorded, no shell fallback; argument arrays only; PR/comment/rule text is untrusted; push only to the PR head branch, never force; quick checks only on user action (XII).
- **Local-first credentials:** the user enters GitHub, Jira and Zephyr keys in the app; they are saved encrypted for the Windows account, never in the database, backups, logs or repo, and never sent back to the window; `.env` is for development and CI only; GitHub API uses a classic PAT with only `repo` + `read:org`; git and Copilot CLI use their own sign-ins, and every child process gets an environment scrubbed of GitHub, Copilot and Jira/Zephyr credential variables; Jira/Zephyr credentials are read-only; the database is embedded and its files live in the data folder the user chose when installing (default: their profile), backed up before every migration (XIII).
- **GitHub contracts:** one typed integration module (Jira/Zephyr get their own); fixture-based contract tests, no real GitHub or Jira in e2e; line comments sent as one review, validated against the diff (XIV).
- **Test data isolation:** live tests, proofs and agent experiments use only the draft test repository named in `docs/test-repository.md`; never real data reached through my GitHub token; agents push or comment only there, on my explicit action, when testing, probing or demonstrating (ordinary development pushes and PRs of this project are fine when I ask); automated tests use fixtures and local repositories only (XV).

## Stack

Next.js (App Router, route handlers/server actions as the local backend) · TypeScript strict · Tailwind CSS v4 · shadcn/ui · Octokit · Electron (Windows desktop shell) · embedded PostgreSQL (`compose.yaml` via Podman for development and CI) + Drizzle · Zod · npm · Node 22 LTS (`.nvmrc`) · Playwright · Lighthouse CI.

## Hallmark and Hairline skills

They live in `.claude/skills/` but are plain files; Copilot can read and run them directly.

- Hallmark gate (run from the repo root): `node .claude/skills/hallmark/scripts/sloplint.mjs <file> --render`
- Hallmark instructions: `.claude/skills/hallmark/SKILL.md`
- Hairline figures: follow `.claude/skills/hairline-create/SKILL.md` (new figure) or `.claude/skills/hairline-adopt/SKILL.md` (from an SVG).

## MCP

`.vscode/mcp.json` (this agent) and `.mcp.json` (Claude Code) declare the same servers. Keep them in sync.
