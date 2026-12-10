# Research: Design Foundation

Every decision below resolves an open point in the Technical Context or a choice the spec left to
planning. No `NEEDS CLARIFICATION` remains.

## R1. How tokens are named when the look is not chosen yet

- **Decision**: Fix the token *names and roles* now ([contracts/tokens.md](./contracts/tokens.md));
  leave the *values* to the Hallmark direction the user picks. Base roles keep the names that
  Hallmark's scaffold writes (`--color-paper`, `--color-ink`, `--color-accent`, `--color-focus`,
  `--font-display`, `--font-body`, `--radius-card`, …), because `design.md` is generated from them.
  Product roles (source, diff, CI, review, label, destructive) are added on top with the same
  `--color-<role>` pattern.
- **Rationale**: The spec requires the user to pick the direction before any token exists. Tasks
  that do not depend on values (checks, sample data, state routing, component structure) can
  proceed in parallel with the direction step. Following Hallmark's names means "lock the system"
  works without renaming.
- **Alternatives**: (a) Choose the look in the plan: rejected, it contradicts the clarification.
  (b) Use shadcn's names (`--background`, `--primary`) as the source: rejected, they hide the
  product roles and would make `design.md` a rename of generated output. shadcn names are mapped
  to tokens instead (R2).

## R2. shadcn/ui and Tailwind v4 over the token file

- **Decision**: Run `shadcn init` with CSS variables enabled, then rewrite the block it generates in
  `globals.css` so every shadcn variable is `var(--color-…)` from `tokens.css`
  (`--background: var(--color-paper)`, `--foreground: var(--color-ink)`,
  `--primary: var(--color-accent)`, `--ring: var(--color-focus)`, `--radius: var(--radius-card)`).
  An `@theme inline` block in `globals.css` exposes tokens as Tailwind utilities
  (`bg-paper`, `text-ink`, `border-rule`, role colors, font and radius). `--spacing` in `@theme` is
  set from the spacing token so `p-4` and similar derive from the scale. Components added with
  `shadcn add` are edited so they contain no arbitrary values (`w-[37px]`, `#fff`).
- **Rationale**: Feature 001 deferred `shadcn init` exactly because its default CSS would add raw
  values before `tokens.css` exists. Mapping, not copying, keeps one source of truth (III).
- **Component sourcing (II)**: project components → 21st MCP → custom. The project has no
  components yet, so shadcn primitives are the foundation itself. The 21st MCP needs browser
  OAuth and this session cannot run it, so it is skipped; the feature does not depend on it.
  If the user signs in later, `PrRow` and `InboxState` are the two places where a 21st suggestion
  is worth checking before the custom version is kept. Props are read from the source `shadcn add`
  writes into `src/components/ui`, not guessed (IX).
- **Alternatives**: Keep shadcn's default theme and override later: rejected (second set of values).
  Hand-write the primitives: rejected (accessibility behaviour of tabs, select and tooltip is what
  shadcn/Radix already provides).

## R3. Fonts, self-hosted with no layout shift

- **Decision**: Two open-license (OFL) families chosen by the direction: one proportional, one
  monospace. Files are committed under `src/fonts/` and loaded with `next/font/local` in
  `layout.tsx`, using `variable` names. `tokens.css` defines `--font-body` and `--font-mono` as
  `var(--font-face-body), <fallback stack>`; the family names appear only in the font loader and
  in `tokens.css`. `next/font` generates the metric-matched fallback (size-adjust and the override
  descriptors), which Hallmark's font rules also require.
- **Rationale**: Self-hosting satisfies "no network" and FR-007. `next/font/local` preloads the
  files and handles `font-display` and fallback metrics, which removes a class of CLS problems.
- **Alternatives**: `@font-face` by hand in `tokens.css`: works, but loses preload and generated
  fallback metrics. `next/font/google`: downloads at build, so the build needs network (conflicts
  with SC-009).
- **Raw-value check consequence**: `src/app/layout.tsx` (loader call) and `src/fonts/` are
  allowed to name font files; no other file may name a family.

## R4. Light and dark theme with no flash

- **Decision**: `:root { color-scheme: light dark; }`, light values in `:root`, dark values in
  `@media (prefers-color-scheme: dark) { :root { … } }`. No script, no `localStorage`, no
  `data-mode` attribute in this feature.
- **Rationale**: The clarification says OS-only. The media query is resolved by the browser before
  first paint, so there is no flash by construction, and the page updates live when the OS setting
  changes. Hallmark's `dark-mode.md` describes an explicit-mode attribute plus an inline script;
  that is only needed for a manual switch, which this feature does not ship. The dark block is
  written so a later `[data-mode]` override (a Setup-page feature) can be added without changing
  token names.
- **Alternatives**: Class-based dark mode with a script: rejected, adds a script and a stored
  preference nobody asked for.
- **Test approach**: Playwright `colorScheme: 'light' | 'dark'` per context, and a test that flips
  the scheme with `page.emulateMedia` on a loaded page and checks the computed background changes.

## R5. How each inbox state gets its own address

- **Decision**: `/?state=<name>` on the home page, where `<name>` is one of `loading`,
  `empty-none`, `empty-hidden`, `empty-unconnected`, `empty-no-match`, `failed`. No parameter
  means the default populated inbox. An unknown value is ignored (shows the default), never an
  error page. The server page parses the value with Zod and passes `forcedState` to
  `InboxScreen`.
- **Rationale**: One page and one component tree. The existing 001 test "no other pages exist"
  (`/about` is 404) stays true. 003 replaces the forced state with a state derived from real data
  and can keep or delete the parameter. A query parameter does make `/` render per request
  (it reads `searchParams`); with bundled data and no I/O this is cheap, and the Lighthouse run on
  both `/` and `/?state=empty-none` guards the budget.
- **Alternatives**: `/preview/inbox/[state]` routes: more pages to lint, test and later remove,
  and they would break the "no other pages" test. A client-only hash: not visible to sloplint
  or a server-rendered screenshot.
- **Where tab, filter, search and sort live**: React state in `InboxScreen`, not the URL. The spec
  asks for the states to be addressable, not the filters; keeping them local avoids designing
  URL syntax that 003 may want to change.

## R6. The Hairline figure and its wrapper

- **Settled during build (T043)**: the kernel is MIT (lucasmarkes/hairline) and loads as a module, so it is
  vendored as `src/components/illustrations/hairline-kernel.js`, byte-identical to the skill's
  `kernel.js` plus one trailing `export default HL;` line (no npm dependency; the licence is kept
  in `HAIRLINE-LICENSE.txt`). The figure is the user-picked **In-tray** concept (two bare letter
  trays that slide out), in `empty-inbox-figure.js`. The wrapper loads it with a plain dynamic
  `import()` inside an effect (not `next/dynamic`) so it can report `data-state="loading|ready|failed"`
  and hide the box when the load fails; under reduced motion it mounts the figure on an unattached
  stage, so only the rest frame is drawn.

- **Decision**: Create one figure with the `hairline-create` skill, using its empty-state concepts,
  and pick the concept with the strongest still pose (the skill's own fallback rule). Convert the
  figure into a client module that the wrapper mounts, vendoring the skill's `kernel.js` as source
  under `src/components/illustrations/` rather than adding the npm package, unless the skill's
  `build.mjs` output cannot be split that way. `HairlineFigure` is the only file allowed to import
  the figure. It is loaded with `next/dynamic` (no server rendering for the figure), reserves its
  box so loading it shifts nothing, draws in `currentColor` and token colors, and renders a single
  static frame when `prefers-reduced-motion: reduce` is set.
- **Rationale**: The skill's output is a standalone HTML file; the wrapper is the only seam where
  constitution V's rules (token colors, lazy load, reduced motion, max one per screen) can be
  enforced and tested. Empty states stay complete without the figure (FR-019), so a failed load
  is invisible apart from the missing picture.
- **Open point, settled during build**: whether the skill's kernel is licensed and structured for
  vendoring. If it is not, add `@lucasmarkes/hairline` as a dependency and check the bundle-size
  line in `quickstart.md`. This is recorded here so the task is not a surprise.
- **Alternatives**: Static SVG instead of the engine: loses the pointer response that makes it a
  Hairline figure and bypasses the skill; rejected. One figure per empty state: spec says one figure
  shared by the empty states.

## R7. The "not available yet" notice

- **Decision**: Refresh, "open in app" and "open on GitHub" stay enabled for keyboard and pointer
  but only announce "Not available yet" in a polite live region (`role="status"`), shown near the
  control for a few seconds and removed on the next action. Prefer an inline status message over a
  toast library; adopt shadcn `sonner` only if its styles map to tokens with no raw values.
- **Rationale**: A disabled button cannot be focused, so keyboard and screen-reader users would
  never learn why. An inline `role="status"` needs no new dependency.
- **Alternatives**: `disabled` buttons with a tooltip: not reachable by keyboard. A modal: too heavy.
- **Exact wording** is a small content choice left to implementation, as the spec allows.

## R8. Contrast check

- **Decision**: `scripts/check-contrast.mjs` reads `src/styles/tokens.css`, resolves both themes
  (`:root` and the dark media block), converts `oklch()` to sRGB, and computes the WCAG 2.x contrast
  ratio for each pair listed in `src/styles/contrast-pairs.json`. Thresholds: 4.5:1 for text,
  3:1 for large text and meaningful non-text. The conversion is about 25 lines and is unit-tested
  against published reference pairs, so no dependency is added.
- **Rationale**: The pair list is the part a person edits, which makes "which role sits on which
  surface" an explicit, reviewed fact. The check fails when a token in a pair is missing, so a
  renamed token cannot silently drop out of the check.
- **Alternatives**: Check rendered pages with axe only: axe tests contrast of text it can see, not
  the roles that no screen shows yet (for example diff colors). A color library such as `culori`:
  fine technically, but a dependency for a small, well-specified conversion.
- **Known limit**: WCAG 2.x ratio, not APCA. Recorded as a shortcut in the script.

## R9. Raw-value check

- **Decision**: `scripts/check-tokens.mjs` scans `src/**/*.{css,ts,tsx}` (excluding
  `src/styles/tokens.css`, `src/fonts/`, and the shadcn variable block that only holds `var()`
  references) and fails on: color literals (`#rgb`, `rgb()`, `hsl()`, `oklch()`, named colors in
  style or `className` contexts), `font-family` and `font-size` declarations with literal values,
  `px`/`rem`/`em` lengths used for spacing or size, and Tailwind arbitrary values (`[...]`) that
  contain a length or color literal. Each failure prints file, line and the value. A short
  allowlist (`0`, `1px` hairlines referenced through `--rule-hair`, `100%`) is in the script.
- **Rationale**: Constitution III says "no hardcoded values"; a CSS-only linter cannot see Tailwind
  class strings, so a small scanner covers both. It is a gate on the *source*; Hallmark's sloplint
  covers the *rendered* result.
- **Alternatives**: Stylelint plus a Tailwind plugin: more configuration and still misses TSX.
  Trusting review: not enforceable (FR-009).
- **Known limit**: it matches patterns, not meaning, so a value built by string concatenation is
  missed. Recorded as a shortcut; the sloplint render tier catches what reaches the screen.

## R10. Extending the existing quality gates

- **Hallmark gate**: `scripts/sloplint-gate.mjs` currently renders `/`. It gets a `PAGES` list
  (default plus the six states) and runs the existing logic per URL, failing if any URL fails.
  The two waivers in `globals.css` (no gutter at 375 px; single placeholder page) are removed.
  Each run starts Chrome once; seven runs add about a minute, within the 15-minute pipeline budget
  from Feature 001.
- **Visual**: the home baselines from 001 are replaced. New baselines: default in light and dark,
  plus each of the six states in light, at three widths (8 views × 3 widths = 24 images). Updated
  only with `npm run test:visual:update`.
- **Accessibility**: axe runs on all seven views in both themes, plus one run with
  `forcedColors: 'active'` on the default view.
- **Performance**: Lighthouse CI adds `/?state=empty-none`. INP test adds one inbox interaction
  (typing in search).
- **CI shape**: the three new scripts are steps in `static`; their unit tests run in `unit`.
  `ci-gate` is unchanged because no job is added (001's rule: a new job must be added to `ci-gate`
  in the same PR; this feature adds none).

## R11. Sample data

- **Decision**: ≥ 24 fictional PRs (≥ 12 per tab) in `src/lib/inbox/sample-data.ts`, validated by a
  Zod schema in `schema.ts` at test time. They cover every CI state, review state and label, a
  draft, long titles, long repository and branch names, a very large count, no checks, and all
  labels on one row. Times are stored as offsets from a constant `SAMPLE_NOW`, so relative text and
  screenshots are stable.
- **Rationale**: A fixed clock is the difference between visual tests that pass on Monday and fail
  on Tuesday. The schema becomes the shape 003 maps GitHub responses onto.
- **Alternatives**: `Date.now()` with frozen browser time in tests: couples every test to a clock
  mock and would not help a human reviewing the page.

## R12. Responsive layout of a PR row

- **Decision**: A row is a list item with a primary link (title) and secondary lines. At 1280 px
  fields sit on one line; at 768 px metadata wraps below the title; at 375 px the row stacks in two
  or three lines with CI and review states as compact badges that still carry text. Long text is
  truncated with CSS ellipsis; the full text stays in the DOM, so assistive technology reads the
  whole value, and a tooltip on the row's link shows it on hover and keyboard focus (FR-021).
- **Rationale**: No extra tab stops for truncated text. SC-003 needs ≥ 10 rows visible at 1280×800,
  which sets the row height budget (about 64–72 px including spacing tokens).
- **Alternatives**: A table: poor reflow at 375 px and heavier semantics for what is a list of links.

## R13. Forced-colors and reduced motion

- **Decision**: State is never carried by color alone: every CI, review, label and source role has
  an icon shape and a text label. Badges and focus rings use borders and `outline` so they survive
  `forced-colors: active`. Every motion token (`--duration-*`, `--ease-*`) is overridden to `0ms` in
  a `prefers-reduced-motion: reduce` block in `tokens.css`, and the skeleton shimmer and the figure
  animation read those tokens, so one rule covers all motion (FR-011).
- **Alternatives**: Per-component media queries: easy to miss one; a token-level override is
  testable in one place.

## Performance decisions (T059, T060)

- The first build streamed a loading shell and swapped in the real inbox; Lighthouse then measured LCP at about 2.7 s. `/` is now a blocking route (`export const instant = false`), so the real inbox is in the first HTML: LCP about 0.6 to 0.8 s, CLS 0.
- Total blocking time came from hydration. Changes that fixed it: native `<select>` and a native `role="switch"` checkbox instead of Radix Select and Switch, a CSS tooltip (Escape hides it, WCAG 1.4.13) instead of Radix Tooltip, a plain `clsx` joiner instead of the `cn` package (which ships and compiles its Tailwind config in the browser), and a ref callback instead of state for the hydration marker (no second render). Result on this machine: median TBT about 145 ms, `npm run perf` passes.
- `cn` joins classes without resolving conflicts, so components keep defaults free of anything a caller overrides. Width utilities are named `bw-*` because a class starting with `border-` is read by a merger as a colour.
- Bundle check: `/` loads 7 scripts, 152 KB gzip. `/?state=empty-none` adds one script, the Hairline figure and engine, 6.3 KB gzip; the figure is not in the initial JavaScript of `/`.
- 21st MCP skipped: not authenticated.

## Baseline

Typecheck, lint, unit, build, e2e (12 tests) and sloplint pass on Node v24.18 (Node 22 not installed locally); format passes with `--end-of-line auto` because `core.autocrlf=true` checks out CRLF; Chrome is available to puppeteer-core.

## Hallmark audit (T057)

`npm run sloplint` renders all seven inbox views with `--scope app`: 0 FAIL, 0 REFLEX, 0 WARN, 0 WAIVED. Two F18 findings (shadcn's `data-slot="badge"` marker read as a picture slot) are dismissed in `src/app/globals.css` with a reason. Judged clauses and finish checks were reviewed by hand against the screenshots: three font weights (400, 500, 800), one filled-primary recipe, no skipped heading level, no tracked capitals or eyebrows, `lang`, title and description present, selection, caret and scrollbar themed, and a toast used only for the invisible "not available yet" effect. No open finding.

## Token gaps

None: no token was added or changed after the lock (T053).

## Picked direction

- **Pick**: Wayfind (Hallmark theme, dealt 2/3 of Console, Wayfind, Blueprint; seed local-first-desktop-style-web-workbench-118c).
- **Genre**: modern-minimal. **Axes**: light/mono/cool, posture committed. **Theme**: signage: cool grey paper, blue-black ink, Chivo Mono throughout, square 2px borders, cobalt for what is live, amber only on ink or under ink text.
- **Themes**: light = Wayfind `platform` colourway, dark = `night` colourway, chosen by the OS setting only.
- **Consequence for R3**: one family (Chivo Mono, OFL) instead of a proportional plus a mono family; `--font-body`, `--font-display` and `--font-mono` resolve to the same face. The user chose to keep Wayfind all-mono and amend spec FR-007 accordingly (2026-12-10).
