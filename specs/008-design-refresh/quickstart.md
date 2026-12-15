# Quickstart: prove the design refresh

How to check each user story end to end once the feature is built. It uses only the fixture stack and fixtures (constitution XV): no real GitHub data, no token.

Links: [spec](spec.md) · [plan](plan.md) · [tokens](contracts/tokens.md) · [theme](contracts/theme-persistence.md) · [margin notes](contracts/margin-notes.md) · [data model](data-model.md)

## Prerequisites

- Node 22 (`.nvmrc`), then `npm ci`.
- For the visual baselines only: Podman running (the baselines are made in a pinned image, `npm run test:visual:update`).
- To look by hand: `npm run stack:fixture` starts the production build against a local fixture GitHub server and its own database. Open `http://127.0.0.1:3000`. The sample review PR is `/pr/lumen-works/web-app/1207?tab=files`. Playwright starts the same stack itself for the e2e runs.

## The gates (run after every group of changes)

```text
npm run typecheck
npm run lint
npm run format:check
npm run check:tokens        # no value outside src/styles/tokens.css
npm run check:contrast      # every pair in contrast-pairs.json, both themes
npm run check:hairline      # still one figure per screen, through the wrapper
npm run test:unit
npm run build
npm run test:e2e            # includes axe in both themes
npm run test:visual         # compares against the regenerated baselines
npm run perf                # Lighthouse CI: LCP < 2.5s, CLS < 0.1, total blocking time < 200ms (INP is in test:e2e)
npm run sloplint            # Hallmark gate: zero FAIL, REFLEX fixed or waived with a reason
```

`npm run verify` runs all of them except `test:visual`.

## Story 1: read everything comfortably (P1)

| Check | How | Expected |
|---|---|---|
| Faces | `tests/e2e/type-scale.spec.ts`: computed `font-family` of a title, a button, a comment, a diff line, a file path, a branch, a commit id | Figtree for the first three, JetBrains Mono for the last three |
| Sizes | same spec, both themes, every screen in the list | comment and AI prose 18px; interface and code 16px; PR title 32px; **no text under 14px**; weights 400 or 500 only |
| Wrapping | open a fixture file with a very long line | the line wraps, keeps its indent, no ellipsis; `document.documentElement.scrollWidth` does not exceed the viewport |
| Colour | `npm run check:contrast` | all pairs pass in both themes, including near-black on each pastel and the control border at 3:1 |
| Roles | look at an added line, a removed line, a passing and a failing check, a pending check, an unresolved thread, an AI note | pastel green, pink, green, pink, butter, butter, sky; each with its sign, icon or shape and word; black text |
| Primary button | look at Submit review in light, then dark | black fill and white text; white fill and black text |

## Story 2: review with notes in the margin (P1)

Open the sample PR's changed files at **1440×900**, then **1280×800**.

| Check | Expected |
|---|---|
| First screen | the AI controls are one bar; the first changed line of the first file is visible without scrolling |
| One line note | level with its line (within one row height), a thin line, equal numbers, "Line 9" |
| Two line note | bar on both rows, bracket spanning them, thin line from its middle, "Lines 9 to 10" |
| Close notes | the lower note moves down just enough; no overlap; both thin lines reach their own lines |
| Hover and focus | hover or focus a note: its rows tint; hover or focus a row: its note highlights |
| Actions | each note still offers what it offers today (edit, dismiss, delete with reason, save as rule, reply, resolve) |
| 1280 wide | the rail is a **Files (14)** button that opens the list |
| 1000 wide | notes fold under their hunk, numbers kept, no thin lines |
| Outdated | the outdated thread shows in its file's margin, labelled Outdated, with no thin line |
| Split layout | notes stay under their line, as today |
| No notes | a file with no note has a full-width code card |
| Toolbar | Model, Rule sets, Instruction and the run button share one row from 1024px; below that they wrap |
| Legend | the summary row shows the three source marks with their words |

Automated in `tests/e2e/margin-notes.spec.ts` and the existing review specs (they must all still pass unchanged apart from the one rewritten assertion in `pr-files.spec.ts`).

## Story 3: choose light or dark (P2)

1. Fresh browser profile, system set to light: the app is light. Click the toggle: dark at once, no reload.
2. Reload, then reopen the browser: still dark, with no light flash (first paint is dark).
3. Change the system to light while the choice is dark: stays dark.
4. In DevTools replace `localStorage` with a throwing object and reload: the app loads in the system theme; the toggle still switches it for the visit.
5. Store `gs-theme = blue`: behaves as no choice.

Automated: the new cases in `tests/e2e/theme.spec.ts` plus unit tests of `src/lib/theme/script.ts`. The three existing theme tests must pass unchanged.

## Story 4: find my way around (P2)

1. Every page (inbox, a PR, drafts, each of the five Setup sections) shows the bar (not sticky): name and its three-shape mark, **Inbox**, **Setup**, toggle; the current page has `aria-current="page"` and an underline.
2. The inbox header still shows "Drafts of closed PRs (n)" when there are drafts; the bar has no Drafts item.
3. At 375px the bar is one row.
   The inbox still shows at least 10 rows fully visible at 1280×800 with the bar (`tests/e2e/inbox.spec.ts`, unchanged).
4. Walk the states (loading, empty variants, failed, not connected, a notice) and the dialogs: same faces, colours, hairlines, shadows, corners and chips; same content and controls as before.

Automated: `tests/e2e/nav.spec.ts` (new), the existing page specs, and the regenerated visual baselines.

## Story 5: the system stays locked (P2)

1. `npm run check:tokens` and `npm run check:contrast` pass.
2. `design.md` describes the Sky system and says it replaces feature 002's monospace-only and system-only-theme rules.
3. `grep` for `Chivo` in `src/` and `design.md` finds nothing except history notes; the Chivo font file and licence are gone.
4. `npm run sloplint`: zero FAIL; each REFLEX listed in the PR description as fixed or waived with its reason.

## Performance and accessibility

- `npm run perf`: LCP < 2.5s, CLS < 0.1 and total blocking time < 200ms on the ten pages of lighthouserc.json. INP < 200ms is measured by `tests/e2e/inp.spec.ts` and the new `tests/e2e/inp-notes.spec.ts` (the PR files page with a draft of 40 comments), which research R11 flags as the risk.
- axe (in `a11y.spec.ts`, both themes, three widths) reports no violations on the inbox, a PR, the review states and Setup.
- Keyboard only: tab through the bar, the toggle, the Files button, the toolbar and a note's actions; focus is always visible and never hidden behind a lifted note.
- Reduced motion on: highlights and the theme change are immediate.
- Forced colours on: every state still shows its icon, shape, word and a border.

## Done when

All gates pass; the stories above pass by hand once on `1280×800` in both themes; the baselines are regenerated and the diff reviewed by the user (spec SC-009: easier to read than today, side by side).
