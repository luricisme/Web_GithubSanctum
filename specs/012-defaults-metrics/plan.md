# Implementation Plan: Defaults and success metrics

**Spec**: [spec.md](./spec.md) | **Branch**: `012-defaults-metrics` | **Date**: 2026-12-27

## Approach

- **Data**: migration 0007: `settings.default_verdict`, `settings.draft_language`; table `repo_languages(owner, name, language)`, unique on lower-case (same shape as `quick_check_commands`).
- **Language**: one optional `language` input on `buildReviewPrompt` and `buildResolvePrompt`; adds one line to the Task section only when it is not English. The value is validated by Zod on save (letters, spaces, hyphens, brackets, 40), so it cannot carry instructions of any length or markup into the Task section.
- **Verdict**: the submit preview carries `defaultVerdict`; the dialog uses it when the draft has none.
- **Setup**: `/setup/defaults`, existing shadcn components, server actions as in `src/app/setup/actions.ts`.
- **Metrics**: pure `successMetrics()` in `src/lib/activity/metrics.ts`; read in `src/server/activity/read.ts`; a plain definition list on `/activity`.

## Constitution check

Tokens and existing components only (II, III); no new hairline figure (V); labelled controls (VI); no new credential, GitHub write or child process (IX, XI, XII); settings live in the local database (XIII); tests use fixtures only (XV).
