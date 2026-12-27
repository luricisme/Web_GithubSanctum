# Implementation Plan: Activity Log

**Branch**: `010-activity-log` | **Date**: 2026-12-27 | **Spec**: [spec.md](spec.md)

## Summary

A read-only server-rendered page `/activity` over `activity_entries`, and a **Rule stats** block in
Setup, Rule sets, over `finding_outcomes` plus the AI findings still in a draft. No migration, no
write, no new dependency, no client script of its own (filters are a GET form, paging is links).

## Technical Context

**Language/Version**: TypeScript strict, Node 22
**Primary Dependencies**: Next.js App Router, Drizzle, Tailwind v4 + existing `ui/` components
**Storage**: existing PostgreSQL tables, unchanged
**Testing**: Vitest (unit, integration), Playwright (e2e, axe, visual), Lighthouse CI, sloplint
**Performance Goals**: page ready within 1 s with 10,000 entries (SC-004)
**Scale/Scope**: one user; one page and one block

## Constitution Check

| Principle | Result |
|---|---|
| I Spec first | PASS |
| II Single UI foundation | PASS: project `Button`, `Select`, `Label`, `Badge` only |
| III Tokens | PASS: no token or `design.md` change |
| IV Hallmark gate | PASS: `/activity` added to the sloplint page list |
| V Hairline | N/A: no figure; the empty log is one line of text |
| VI Accessibility | PASS: labelled selects, real links, "Failed" in words; axe on the page |
| VII Performance | PASS: server-rendered, 50 rows; added to Lighthouse CI |
| VIII Testing | PASS: unit, integration, e2e, visual |
| IX Tooling | PASS: no new tool, no secret |
| X Spec Kit | PASS |
| XI Human in the loop | N/A: no write; this is the reading side of the log |
| XII Safe execution | N/A: no Copilot CLI or git |
| XIII Local-first | PASS: local reads; raw `detail` never reaches the page |
| XIV GitHub contracts | N/A: no GitHub call |
| XV Test data | PASS: seeded fixture rows with made-up names |

## UI Plan

| Component / Page | Source | Tokens used | Hairline? |
|---|---|---|---|
| `/activity` page (filters, day groups, rows, pager) | project `ui/` + custom markup | rule, ink-2, muted, destructive | no |
| `RuleStats` block in Rule sets | custom markup | rule, ink-2 | no |
| Nav link "Activity" | existing `NavLinks` | unchanged | no |

**Tools & MCP servers used**: Playwright, Hallmark sloplint.

## Project Structure

```text
src/lib/activity/view.ts          # types, filter parsing, entry -> row, rule stat counting (pure)
src/server/activity/read.ts       # the three queries
src/app/activity/page.tsx         # the page
src/components/sections/setup/rules/RuleStats.tsx
tests/unit/activity/view.test.ts
tests/integration/activity-read.test.ts
tests/e2e/activity.spec.ts
```

**Structure Decision**: the existing lib / server / app / components layering.
