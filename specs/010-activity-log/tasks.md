# Tasks: Activity Log

## Foundation

- [x] T001 [US1] `src/lib/activity/view.ts`: types, filter parsing, entry to row, rule stat counting; unit tests in `tests/unit/activity/view.test.ts`
- [x] T002 [US1] `src/server/activity/read.ts`: entries page, repositories with entries, rule stats; `tests/integration/activity-read.test.ts`

## US1 and US2: the log and its filters

- [x] T003 [US1] [US2] `src/app/activity/page.tsx` with filters, day groups, pager, empty, no-match and service-down states
- [x] T004 [US1] "Activity" link in `NavLinks.tsx`; `tests/e2e/nav.spec.ts`

## US3: rule stats

- [x] T005 [US3] `RuleStats.tsx` in `RuleSetsPanel`

## Quality gates

- [x] T006 `tests/e2e/activity.spec.ts`; seed action in `scripts/fixture-stack.ts`; `/activity` in the a11y, width, visual, sloplint and Lighthouse lists
- [x] T007 typecheck, lint, token checks, unit, integration, build, e2e, sloplint, perf
- [x] T008 Visual baselines in the Podman container
- [x] T009 Update `docs/product.md` (navigation, rule stats, roadmap note)
