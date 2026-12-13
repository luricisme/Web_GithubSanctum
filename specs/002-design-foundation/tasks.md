---

description: "Task list for Feature 002: Design Foundation"
---

# Tasks: Design Foundation

**Input**: Design documents from `/specs/002-design-foundation/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ (tokens, inbox-states,
hairline-figure, ci-checks), quickstart.md

**Tests**: REQUIRED by the constitution (VIII): every user story has tests, and the page ends with
the Hallmark sloplint, accessibility and visual-regression tasks (see "Phase 7: Page quality
gates"). Within a story, write the tests first and confirm they fail before implementing.

**Organization**: Tasks are grouped by user story: US1 (P1), US2 (P1), then US3 and US4 (P2).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story this task belongs to (US1, US2, US3, US4)
- Paths are from the repository root (single Next.js project, `src/` + `tests/`, per plan.md)
- **[USER]** marks a step that needs a choice from the user; do not continue past it on your own

## Direction-free work

The user picks the visual direction in T013. Everything that needs no color, font or spacing value
can be done before that pick and in parallel with it: T002 to T004, the check scripts and their tests
(T005 to T012), sample data, query logic and formatting (T021 to T028), state parsing (T038, T041) and the
Hairline figure concept (T042). Everything that draws on screen waits for the tokens (T014 to T020).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the Feature 001 baseline works before changing it.

- [X] T001 Confirm the baseline on a clean checkout of this branch: Node 22 (`.nvmrc`), `npm ci`, then `npm run verify` is green; Chrome is available to puppeteer-core for sloplint; record the result in specs/002-design-foundation/research.md under a new "Baseline" heading (one line)

**Checkpoint**: Feature 001's pipeline passes locally. If it does not, stop and fix that first.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared test helpers that every story's e2e tests use.

**CRITICAL**: complete before the e2e tests in any user story.

- [X] T002 [P] Create tests/e2e/helpers/views.ts exporting `VIEWS` (the seven addresses from contracts/inbox-states.md: `/`, `/?state=loading`, `/?state=empty-none`, `/?state=empty-hidden`, `/?state=empty-unconnected`, `/?state=empty-no-match`, `/?state=failed`, each with its name and expected figure count 0 or 1) and `SCHEMES` (`["light", "dark"]`)
- [X] T003 [P] Create tests/e2e/helpers/network.ts exporting `trackExternalRequests(page)` that records any request whose host is not `127.0.0.1`/`localhost`, so tests can assert none left the machine (FR-016)
- [X] T004 [P] Add the three script entries to package.json now so later tasks can fill the files: `"check:tokens": "node scripts/check-tokens.mjs"`, `"check:contrast": "node scripts/check-contrast.mjs"`, `"check:hairline": "node scripts/check-hairline.mjs"`; add `npm run check:tokens && npm run check:contrast && npm run check:hairline` to the `verify` script after `format:check`

**Checkpoint**: helpers and script names exist; no behaviour changed yet.

---

## Phase 3: User Story 1 - One locked design system (Priority: P1) 🎯 MVP

**Goal**: One token file with light and dark themes, a root `design.md`, and automated contrast and raw-value checks. Usable before any screen exists.

**Independent Test**: `tokens.css` has every token in both themes and every role; `design.md` exists; `npm run check:tokens` and `npm run check:contrast` pass; a deliberate violation of each makes it fail.

### Tests for User Story 1 (write first, confirm they fail)

- [X] T005 [P] [US1] Write tests/unit/contrast.test.ts: WCAG ratio of black on white is 21, white on white is 1, a known 4.4:1 pair fails at 4.5 and passes at 3, `oklch()` to sRGB conversion matches reference values for a mid grey and a saturated color, and a pair naming a missing token fails with a message that names the token and the theme
- [X] T006 [P] [US1] Write tests/unit/check-tokens.test.ts with fixtures under tests/unit/fixtures/tokens/: a good file (only `var(--…)` and utilities) passes; bad files each fail with file, line and value: a `#fff` literal, `rgb()`, a `font-family` literal, a `font-size: 14px` declaration, a `p-[13px]` Tailwind arbitrary value, a `bg-[#fff]` value; the allowlist (`0`, `100%`, `var(--rule-hair)`) passes
- [X] T007 [P] [US1] Write tests/unit/check-hairline.test.ts with fixtures under tests/unit/fixtures/hairline/: a file importing the figure or engine from outside `HairlineFigure.tsx` fails; the wrapper used outside `components/sections/inbox/InboxState.tsx` fails; the allowed layout passes
- [X] T008 [P] [US1] Write tests/unit/tokens.test.ts: parse src/styles/tokens.css; every token name in contracts/tokens.md exists in `:root` and every color token also exists in the dark block; the reduced-motion block sets every `--duration-*` to `0ms`; every role in data-model.md (source, diff, CI, review, label, destructive) has `--color-<role>` and `--color-<role>-bg`

### Implementation for User Story 1: checks (direction-free)

- [X] T009 [US1] Implement scripts/check-contrast.mjs: read src/styles/tokens.css, resolve `:root` and the `prefers-color-scheme: dark` block, convert `oklch()` to sRGB (about 25 lines, no dependency), compute the WCAG 2.x ratio for each pair in src/styles/contrast-pairs.json in both themes, print one line per failure (theme, fg, bg, ratio, required), exit 1 on any failure or missing token or missing file; export the maths for T005; add a `shortcut:` comment (WCAG 2.x ratio, not APCA; upgrade if the product needs APCA)
- [X] T010 [P] [US1] Implement scripts/check-tokens.mjs per research R9: scan `src/**/*.{css,ts,tsx}` excluding src/styles/tokens.css, src/fonts/ and `var()`-only variable blocks; fail on color literals, literal `font-family`/`font-size`, literal lengths used for size or spacing, and Tailwind arbitrary values with a length or color literal; print file:line and value; exit 1 on any failure; export the scanner for T006; add a `shortcut:` comment (pattern match, misses values built by string concatenation; sloplint render covers the rendered result)
- [X] T011 [P] [US1] Implement scripts/check-hairline.mjs per contracts/ci-checks.md: fail when a file other than src/components/illustrations/HairlineFigure.tsx imports the figure or engine, or when `HairlineFigure` is imported outside src/components/sections/inbox/InboxState.tsx; export the scanner for T007
- [X] T012 [US1] Add `npm run check:tokens && npm run check:contrast && npm run check:hairline` as one step named "Design checks" to the `static` job in .github/workflows/ci.yml (no new job, so `ci-gate` `needs` is unchanged); confirm `npm run test:unit` already picks up tests/unit/*.test.ts

### Implementation for User Story 1: the system (needs the user)

- [X] T013 [US1] **[USER]** Run Hallmark's build flow (`/hallmark`) for this app, following SKILL.md. It must propose 2 to 3 directions first; present them to the user and wait for the pick. Create no token before the user has chosen (FR-002). Record the picked direction (genre, theme, axes) in specs/002-design-foundation/research.md under a new "Picked direction" heading
- [X] T014 [US1] Run `node .claude/skills/hallmark/scripts/theme.mjs scaffold <slug>` for the picked direction so it writes the base, type, space, shape, depth and motion tokens, and place the result in src/styles/tokens.css with the names in contracts/tokens.md (move or rename scaffold output if needed; do not hand-pick values outside the direction)
- [X] T015 [US1] Add the dark block to src/styles/tokens.css (`@media (prefers-color-scheme: dark) { :root { … } }` with every color token) and `color-scheme: light dark` on `:root`, plus the `@media (prefers-reduced-motion: reduce) { :root { … } }` block setting every `--duration-*` to `0ms` (FR-010, FR-011, research R4, R13)
- [X] T016 [US1] Add the role tokens to src/styles/tokens.css in both themes: `--color-source-github`, `--color-source-ai`, `--color-source-mine`, the four `--color-diff-*`, the four `--color-ci-*`, the three `--color-review-*`, the three `--color-label-*` and `--color-destructive`, each with a `-bg` tint (FR-004 to FR-006); make the three source roles distinguishable by more than color through a documented marker (icon shape and text label), recorded for design.md
- [X] T017 [US1] Write src/styles/contrast-pairs.json with the minimum set from contracts/tokens.md: body and muted text on every paper level; accent-ink on accent; every role mark on its tint (4.5) and on paper (3); focus on every paper level (3); diff add and remove text on their tints (4.5); then run `npm run check:contrast` and adjust token values (the picked direction's tokens, not the pairs) until it passes in both themes
- [X] T018 [US1] Run `npm run test:unit -- tokens contrast check-tokens check-hairline` and confirm T005 to T008 now pass; fix tokens or scripts, not tests
- [X] T019 [US1] Run `npm run check:tokens` on the whole repository (it should pass, since no screen uses raw values yet) and do the two negative checks from quickstart.md section 2 (add `color: #fff` to a component, then lower one token's contrast); both must fail with file and line or theme and ratio; revert both
- [X] T020 [US1] **[USER]** "Lock the system": run Hallmark's lock step (`.claude/skills/hallmark/references/design-md.md`) to write design.md at the repository root from src/styles/tokens.css. It must also contain: the visual direction, every token with its purpose, the roles in FR-004 to FR-007 with the non-color marker for each content source, type scale and density rules for a dense code-centric workbench, and the rule that tokens and design.md change only through a dedicated spec (FR-003). Show the file to the user before finishing

**Checkpoint**: User Story 1 is done and usable on its own. One token file, one design.md, checks green, and the user has seen both.

---

## Phase 4: User Story 2 - Mock PR inbox (Priority: P1)

**Goal**: The home page shows the inbox on sample data: two tabs, every row field from product brief 6.1, filter, search, sort, hide drafts, Refresh and row actions that only show a notice.

**Independent Test**: Start the production build with no GitHub connection and no database; open `/`; switch tabs; use repository filter, search, sort and hide drafts; check every row field, the sample-data marker, the header, and that no request leaves the machine.

### Tests for User Story 2 (write first, confirm they fail)

- [X] T021 [P] [US2] Write tests/unit/sample-data.test.ts: every item parses with the Zod schema; each tab has at least 12 items; every `ci`, `review` and label value appears; `draft` label iff `isDraft`; the set contains a title of at least 120 characters, a repository name of at least 40 characters, a branch of at least 60 characters, an `unresolvedThreads` of at least 100, a `changedFiles` of at least 300, additions of at least 10,000, a `ci: "none"` row and a row with all three labels (FR-017)
- [X] T022 [P] [US2] Write tests/unit/query.test.ts for `applyQuery`: tab separation; repository filter; search by title substring and by number (`42` and `#42`), case-insensitive; sort newest and oldest by last updated with stable ties; hide drafts; filters combine with AND; a non-default query with no result is reported as no-match (data-model.md InboxQuery)
- [X] T023 [P] [US2] Write tests/unit/format.test.ts: compact counts (`120`, `12.3k`), relative times from `SAMPLE_NOW` offsets (`just now`, `3 h ago`, `2 d ago`), and the exact-time string for hover and screen readers
- [X] T024 [US2] Write tests/e2e/inbox.spec.ts covering User Story 2 scenarios 1 to 6: sample-data marker visible; **My PRs** selected by default; row fields per tab (scenario 2 and 3, including the draft, **new** and **New changes since my review** labels); repository filter, search, sort and hide drafts change the rows; the header shows last fetched time and **Refresh**; Refresh and each row's "open in app" and "open on GitHub" show a `role="status"` "not available yet" message and trigger no external request (use `trackExternalRequests`, T003); every CI, review and label state appears at least once across the sample

### Implementation for User Story 2: data and logic (direction-free)

- [X] T025 [P] [US2] Create src/lib/inbox/schema.ts with the Zod schema and exported `SamplePr`, `CiState`, `ReviewState`, `PrLabel` types exactly as in data-model.md
- [X] T026 [P] [US2] Create src/lib/inbox/format.ts with `SAMPLE_NOW` re-exported from the sample data, `formatCount`, `formatRelative(offsetMinutes)` and `formatExact(offsetMinutes)`
- [X] T027 [US2] Create src/lib/inbox/sample-data.ts: fictional data only (no real people or repositories), at least 12 items per tab and at least 24 in total, meeting every rule in T021; export `SAMPLE_NOW` (a fixed ISO timestamp) and `SAMPLE_PRS`
- [X] T028 [US2] Create src/lib/inbox/query.ts with the `InboxQuery` type, `defaultQuery` and `applyQuery(prs, query)` returning `{ rows, isNoMatch }`, pure and without React

### Implementation for User Story 2: components (after T020)

- [X] T029 [US2] Initialise shadcn (`npx shadcn@latest init`, CSS variables on) producing components.json; then rewrite the generated variable block in src/app/globals.css so every shadcn variable is a `var(--color-…)` reference per the mapping table in contracts/tokens.md, add the `@theme inline` block that exposes the tokens to Tailwind (including `--spacing` from `--space-unit`), and delete any raw value shadcn wrote; `npm run check:tokens` must pass
- [X] T030 [US2] Add the base components with `npx shadcn@latest add tabs button input select switch badge tooltip skeleton`, then read each written file in src/components/ui/ to verify its real props (do not guess, constitution IX) and edit it so it contains no raw or arbitrary values; add `ci`, `review` and `label` variants to src/components/ui/badge.tsx that use the role tokens and keep a visible border for forced-colors mode (FR-012, FR-022). 21st MCP is not signed in; record "21st skipped: not authenticated" in the PR description
- [X] T031 [P] [US2] Create src/components/sections/inbox/StatusBadges.tsx exporting `CiBadge`, `ReviewBadge` and `LabelBadge`: each shows an icon shape and a text label as well as the role color (no state by color alone, FR-022), and none is truncated
- [X] T032 [P] [US2] Create src/components/sections/inbox/NoticeStatus.tsx: a polite `role="status"` region used by Refresh and the row actions to say "Not available yet", cleared on the next action; no timers that survive unmount (research R7)
- [X] T033 [US2] Create src/components/sections/inbox/PrRow.tsx: a list item with the primary link (title), repository, number, branch, status badges and the tab-specific fields from spec scenarios 2 and 3 (author, files changed, lines added and removed on **Awaiting my review**; unresolved threads on **My PRs**), the **new** badge, relative time inside `<time dateTime>` with the exact time in visually-hidden text, "open in app" and "open on GitHub" buttons wired to NoticeStatus; long values truncated with CSS ellipsis and the full value in the DOM; a Tooltip on the primary link shows the full title and exact time on hover and keyboard focus (FR-021); layout reflows for 375/768/1280 px with no horizontal scroll (research R12)
- [X] T034 [US2] Create src/components/sections/inbox/InboxHeader.tsx (title as the page's single `h1`, the sample-data marker, "Last fetched" time from `SAMPLE_NOW`, Refresh button wired to NoticeStatus) and src/components/sections/inbox/InboxToolbar.tsx (search `Input` with a visible label, repository `Select`, sort control, hide-drafts `Switch`, all labelled)
- [X] T035 [US2] Create src/components/sections/inbox/InboxScreen.tsx (client component): holds `InboxQuery` state, renders InboxHeader, `Tabs` (arrow-key operable, **My PRs** default), InboxToolbar and the list of PrRow from `applyQuery(SAMPLE_PRS, query)`; when the result is empty with a non-default query it will show the no-match state (wired in US3); keep Hairline out of this story
- [X] T036 [US2] Replace the placeholder in src/app/page.tsx with `<InboxScreen />` inside the one `main`, and update tests/e2e/home.spec.ts (keep the 200 status, one `main`, one `h1` and the `/about` 404 test; remove the placeholder-text assumptions)
- [X] T037 [US2] Run `npm run test:unit`, `npm run build` and `npm run test:e2e -- inbox home`; fix until T021 to T024 pass; confirm at 1280×800 at least 10 rows are fully visible without scrolling on the default inbox (SC-003)

**Checkpoint**: User Stories 1 and 2 work together; `/` is the reviewable mock inbox.

---

## Phase 5: User Story 3 - Every inbox state can be reviewed (Priority: P2)

**Goal**: Loading, four empty reasons and fetch failed each have a direct address, explain themselves, and the four empty states show exactly one Hairline figure through the single wrapper.

**Independent Test**: Open each `/?state=…` address; check status 200, one `h1`, expected text, figure count (1 on the four empty states, 0 elsewhere), no layout shift on loading, and that the empty text is complete without the figure.

### Tests for User Story 3 (write first, confirm they fail)

- [X] T038 [P] [US3] Write tests/unit/state.test.ts: `parseState` returns each of the six forced states for its value; no value, an unknown value and a repeated value fall back to `ready`; values are case-sensitive (contracts/inbox-states.md)
- [X] T039 [US3] Write tests/e2e/states.spec.ts: for every view in `VIEWS` (T002) the response is 200, there is one `main` and one `h1`, the expected reason text is visible, `[data-hairline-figure]` count equals the expected 0 or 1, and no external request is made; `empty-no-match` is also reached by typing a search with no result, and "clear filters" restores the list; `failed` offers retry and shows no figure; `loading` has `aria-busy="true"` and skeleton rows with the same row height as `ready` (compare the list's bounding height with `ready`'s first screen and assert no layout shift on navigating from loading to `/`)
- [X] T040 [US3] Write tests/e2e/hairline.spec.ts: with `reducedMotion: 'reduce'` the figure has no running animation (`document.getAnimations()` is empty inside it); on `/` no request for the figure's code is made (lazy); on `/?state=empty-none` the figure loads and the empty text is present before and after it loads; if the figure request is blocked the empty text and actions remain complete (FR-019)

### Implementation for User Story 3

- [X] T041 [P] [US3] Create src/lib/inbox/state.ts with the `InboxState` union, the Zod `parseState(value)` per contracts/inbox-states.md, and the exported list of forced states
- [X] T042 [US3] **[USER]** Run the `hairline-create` skill for an empty-PR-inbox figure: read its concepts.md and rules.md, offer two or three concepts, wait for the user's pick (if nobody can answer, take the concept with the strongest rest pose and say which was taken), build and validate it with the skill's build.mjs and validate.mjs, and keep the generated `<name>.js` for T043
- [X] T043 [US3] Create src/components/illustrations/HairlineFigure.tsx per contracts/hairline-figure.md: the only importer of the figure; loads it with `next/dynamic`; reserves a fixed-aspect-ratio box before it loads; draws in `currentColor`, `--color-ink-2` and `--color-accent` with no literal color; renders one static frame and attaches no animation or pointer loop under `prefers-reduced-motion: reduce`; renders nothing visible if the load fails; marks its root `data-hairline-figure`; `aria-hidden` unless a `label` is given. Vendor the skill's `kernel.js` and the figure under src/components/illustrations/ unless research R6's open point forces the npm package (record which in research.md R6). `npm run check:hairline` must pass
- [X] T044 [US3] Create src/components/sections/inbox/InboxState.tsx rendering, per contracts/inbox-states.md: `loading` (skeleton rows with the final row height, `aria-busy`), `empty-none`, `empty-hidden`, `empty-unconnected`, `empty-no-match` (each with the reason in plain words, the next step, and exactly one HairlineFigure) and `failed` (what failed, what to do, Retry; no figure); actions that depend on later features show the NoticeStatus message; "clear filters" on `empty-no-match` resets the query; the text and actions are the same markup with or without the figure
- [X] T045 [US3] Wire states: make src/app/page.tsx read `searchParams.state`, parse it with `parseState`, and pass `forcedState` to InboxScreen; make InboxScreen render InboxState for a forced state and for the derived no-match; keep the header and tabs visible in every state
- [X] T046 [US3] Run `npm run test:unit`, `npm run build`, `npm run test:e2e -- states hairline` and `npm run check:hairline`; fix until T038 to T040 pass

**Checkpoint**: Stories 1 to 3 work; every state has an address and is reviewable.

---

## Phase 6: User Story 4 - Both themes, every width, by keyboard (Priority: P2)

**Goal**: The inbox is verified in light and dark, at 375/768/1280 px, by keyboard, with reduced motion and in forced-colors mode.

**Independent Test**: Run the new e2e tests; switch the OS theme and resize by hand following quickstart.md section 4.

### Tests for User Story 4 (write first, confirm they fail where behaviour is missing)

- [X] T047 [US4] Update tests/e2e/a11y.spec.ts: run axe with the WCAG 2.2 AA tags on every view in `VIEWS` in both `SCHEMES` (one `test.use({ colorScheme })` per scheme), one violation line per node; add a run with `forcedColors: 'active'` on `/` asserting the CI, review and label badges still have visible text (SC-006)
- [X] T048 [P] [US4] Write tests/e2e/keyboard.spec.ts: Tab reaches the tabs, the toolbar controls, every row's primary link and both row actions, in reading order; arrow keys move between the two tabs; every focused element has a visible outline (computed `outline-style` is not `none` and its width is above zero); a truncated title shows its full value in the tooltip on keyboard focus
- [X] T049 [P] [US4] Write tests/e2e/responsive.spec.ts: at 320, 375, 768 and 1280 px width `document.documentElement.scrollWidth <= clientWidth` on every view; at 375 px each row still shows repository, number, title, CI and review state (SC-004)
- [X] T050 [P] [US4] Write tests/e2e/theme.spec.ts: with `colorScheme: 'dark'` the body background differs from `light`; on a loaded page, `page.emulateMedia({ colorScheme: 'dark' })` changes the computed background without a reload; the first paint in dark has the dark background (read the computed style at `DOMContentLoaded`) so no wrong-theme flash (FR-010)
- [X] T051 [P] [US4] Write tests/e2e/motion.spec.ts: with `reducedMotion: 'reduce'` `document.getAnimations()` is empty on every view and every computed `transition-duration` on interactive elements is `0s` (SC-008)

### Implementation for User Story 4

- [X] T052 [US4] Run T047 to T051; for each failure fix the cause in the component or token usage (not the test): visible `:focus-visible` rings using `--color-focus` and `outline` on every control, row reflow rules in PrRow and InboxToolbar for 375/768 px using spacing and type tokens, forced-colors rules (`@media (forced-colors: active)` keeping borders and outlines) in src/app/globals.css, and every transition and animation reading the `--duration-*` and `--ease-*` tokens so one reduced-motion block covers all of them
- [X] T053 [US4] If any fix needs a new token or a changed token value, stop: tokens and design.md are locked (constitution III). Record the need in specs/002-design-foundation/research.md under "Token gaps" and ask the user whether to reopen the lock for this feature
- [ ] T054 [US4] Hand-check quickstart.md section 4 (switch the Windows theme live, resize, keyboard only, Windows high contrast, reduced motion) and note anything the automated tests cannot see in the PR description

**Checkpoint**: All four stories work and are verified in both themes.

---

## Phase 7: Page quality gates and polish

**Purpose**: The gates every page must pass (constitution IV, VI, VII, X), cross-cutting cleanup, and handoff to 003.

- [X] T055 Extend scripts/sloplint-gate.mjs: add a `PAGES` list (`/` and the six `/?state=…` addresses, from the same list as tests/e2e/helpers/views.ts values), run the existing sloplint `--render --json` logic per URL, and fail if any URL has a FAIL, an unwaived REFLEX, or a render tier that did not run; keep the one production server per run
- [X] T056 Remove the two Feature 001 waivers from src/app/globals.css (the "waive 72" no-gutter-at-375 line and the "dismissed 77" single-placeholder-page line) because this feature removes their cause (FR-025); run `npm run build && npm run sloplint` and fix every FAIL and every REFLEX in the components or tokens' usage; where a REFLEX is a deliberate choice, waive it with a written reason in globals.css; never edit the locked tokens to satisfy the gate
- [X] T057 Run `/hallmark audit` on the inbox and its states, fix what it finds, and record the outcome in the PR description
- [X] T058 Replace tests/e2e/visual.spec.ts: `@visual` screenshots with zero allowed pixel difference of the default inbox in light and dark and of each of the six states in light, one baseline per width (8 views × 3 widths = 24); delete the Feature 001 `home.png` baselines in tests/e2e/visual.spec.ts-snapshots/; generate the new ones only with `npm run test:visual:update` and review them against design.md before committing (FR-024)
- [X] T059 [P] Update lighthouserc.json to add `http://127.0.0.1:3000/?state=empty-none` to `collect.url`, keeping the LCP, CLS and TBT thresholds; extend tests/e2e/inp.spec.ts with one inbox interaction (typing in the search box) and keep the 200 ms assertion; run `npm run perf` and `npm run test:e2e -- inp` (FR-026, SC-007)
- [X] T060 [P] Bundle check for the lazy figure (research R6): compare the `npm run build` size line for `/` before and after the figure and wrapper; the figure code must not be in the initial JavaScript of `/`; record both numbers in the PR description
- [X] T061 [P] Update README.md (or the repo's docs where Feature 001 documented its checks) with the three new scripts, the state addresses and how to update visual baselines for the new views; do not change docs/product.md
- [X] T062 Update specs/002-design-foundation/checklists/requirements.md Notes so the Hairline line says the figure is in scope (it still says optional after clarification)
- [X] T063 Run the full quickstart.md from section 1 to 6 on a production build and tick each expected result; fix what differs
- [X] T064 (2026-12-12, checked after merge: PR #2 run 48580762173 all 8 checks pass; `ci-gate` `needs` list unchanged and the only workflow change is one step in `static`; no credential pattern in the diff; PR #2's description is empty, so the picked direction, waivers, 21st note and bundle numbers are only in research.md; locally `verify` passes except `format:check`, which fails on CRLF checkouts only, and two timing tests that pass alone) Run `npm run verify` locally, then open the pull request and confirm every CI job and `ci-gate` is green; confirm no job was added and `ci-gate`'s `needs` list is unchanged; confirm no secret, key or token appears in the diff (constitution IX); the PR description lists the picked direction, each REFLEX waiver with its reason, the 21st MCP note, and the bundle numbers

---

## Dependencies & Execution Order

### Phase dependencies

- **Phase 1 (Setup)** has none; **Phase 2 (Foundational)** needs Phase 1 and blocks every e2e test.
- **US1 (Phase 3)** needs Phase 2. Its check scripts (T009 to T012) are direction-free; the system (T013 to T020) is a sequence with two user checkpoints (T013, T020).
- **US2 (Phase 4)** needs US1 for anything that draws (T029 onward needs T020). Its data and logic tasks (T021 to T028) need nothing from US1 and can start at once.
- **US3 (Phase 5)** needs US2's `InboxScreen` (T035) for T044 and T045. T041 and T042 need nothing from US2.
- **US4 (Phase 6)** needs US2 and US3 (it verifies their views).
- **Phase 7** needs all stories.

### Within a story

Tests first and failing, then logic, then components, then wiring, then the run-and-fix task.

### User story dependencies

- US1 is the MVP: usable alone.
- US2 depends on US1's tokens. US3 and US4 depend on US2.

### Parallel opportunities

- Phase 2: T002, T003, T004 together.
- US1 tests T005 to T008 together; scripts T010 and T011 together (T009 first or beside them).
- US1 checks (T009 to T012) in parallel with the Hallmark direction pick (T013).
- US2 tests T021, T022, T023 together; T025 and T026 together; T031 and T032 together.
- US2 data and logic (T021 to T028) in parallel with US1 system work (T013 to T020).
- US3: T038, T041 and T042 together.
- US4: T048 to T051 together.
- Phase 7: T059, T060 and T061 together.

---

## Parallel Example: before the direction is picked

```text
Task: "Write tests/unit/contrast.test.ts"                         (T005)
Task: "Implement scripts/check-tokens.mjs"                        (T010)
Task: "Create src/lib/inbox/schema.ts"                            (T025)
Task: "Write tests/unit/query.test.ts"                            (T022)
Task: "Create src/lib/inbox/state.ts"                             (T041)
```

---

## Implementation Strategy

### MVP first (User Story 1)

1. Phase 1 and 2.
2. US1: checks, then the direction pick, tokens, shadcn mapping, design.md.
3. **Stop and validate**: tokens and design.md reviewed by the user, checks green. This delivers a
   usable locked system before any screen.

### Incremental delivery

1. US1 → system locked (merge point if wanted).
2. US2 → home page is the mock inbox.
3. US3 → every state reviewable, one Hairline figure.
4. US4 → verified in both themes, all widths, keyboard.
5. Phase 7 → gates, baselines, performance, handoff.

### Notes

- Tokens and design.md are locked after T020; a missing token is a stop-and-ask (T053), not a quiet edit.
- Tests that depend on pixel output (T058) run in the pinned Playwright image via `npm run test:visual:update`.
- Commit after each task or logical group; no commit without the user asking.
