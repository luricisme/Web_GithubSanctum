# Contract: CI checks added or changed

Extends `specs/001-project-scaffold/contracts/ci-checks.md`. No job is added, so `ci-gate`'s `needs`
list stays the same. Every check is an `npm run` script, run by CI and locally alike.

## New scripts

| Script | Runs in | Fails when | Output |
|--------|---------|------------|--------|
| `npm run check:contrast` | `static` | A pair in `contrast-pairs.json` is below its minimum in light or dark; a token named in a pair is missing in either theme | One line per failure: theme, fg, bg, ratio, required |
| `npm run check:tokens` | `static` | A color literal, literal `font-family`/`font-size`, literal length used for size or spacing, or a Tailwind arbitrary value with a length or color literal appears outside `tokens.css`, `src/fonts/` and the allowlist | One line per failure: file:line, value |
| `npm run check:hairline` | `static` | A file other than `HairlineFigure.tsx` imports the figure or engine; the wrapper is used by a file outside `components/sections/inbox/InboxState.tsx` | One line per failure: file:line |

Unit tests for all three (known-good and known-bad fixtures, WCAG reference pairs for the contrast
maths) run in the existing `unit` job through `npm run test:unit`.

## Changed checks

| Check | Change |
|-------|--------|
| `npm run sloplint` | Runs against `/` and the six `/?state=…` addresses; any FAIL, any unwaived REFLEX, or any run where the render tier did not run fails the gate. The 001 waivers in `globals.css` are removed |
| `npm run test:e2e` (axe) | Every view, light and dark; one run in `forcedColors: 'active'` on the default view |
| `npm run test:visual` | New baselines (8 views × 3 widths). Replaces `home.png`. Updated only by `npm run test:visual:update` |
| `npm run perf` | Adds `http://127.0.0.1:3000/?state=empty-none` to the Lighthouse URLs; same thresholds |
| INP test | Adds typing in the search box on the default view |

## Failure behaviour

A new or changed check that cannot run (missing tokens file, Chrome not found) fails; it never passes
vacuously (same rule as the sloplint render tier in Feature 001).
