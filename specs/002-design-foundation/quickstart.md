# Quickstart: Validating the Design Foundation

A run-through that proves the feature works end to end. It assumes Feature 001 is merged, Node 22
(`.nvmrc`) and `npm ci` done. No database, no `.env` and no network are needed.

## 1. Build the system (needs the user)

1. Run Hallmark's build flow for this app. It proposes 2–3 directions; **the user picks one**.
2. Hallmark writes `src/styles/tokens.css` (light, dark, reduced-motion blocks) using the names in
   [contracts/tokens.md](./contracts/tokens.md), then add the role tokens and
   `src/styles/contrast-pairs.json`.
3. Run "lock the system": `design.md` appears at the repo root.

Expect: `design.md` lists the picked direction and every role; `tokens.css` has every token in both
themes.

## 2. Static checks

```text
npm run check:tokens      # 0 raw color, font, size or spacing values outside tokens.css (SC-001)
npm run check:contrast    # 0 failing pairs in light and dark (SC-002)
npm run check:hairline    # only the wrapper renders a figure
npm run typecheck && npm run lint && npm run format:check
```

Negative check: add `color: #fff` to any component and `check:tokens` must fail, naming file and
line; change one token in `tokens.css` to a low-contrast value and `check:contrast` must fail.
Revert both.

## 3. Run the inbox

```text
npm run build && npm run start      # http://127.0.0.1:3000
```

Open each address and confirm (spec User Stories 2 and 3):

| Address | Expect |
|---------|--------|
| `/` | Sample-data marker; tab **My PRs** selected; ≥ 10 rows visible at 1280×800; every row field from 6.1 |
| `/` then **Awaiting my review** | ≥ 12 rows; "new" and "new changes since my review" labels |
| `/` search, sort, hide drafts, filters | Rows change as expected; a query that matches nothing shows the no-match state; "clear filters" restores the list |
| `/?state=loading` | Skeleton rows; no layout jump when switching to `/` |
| `/?state=empty-none`, `empty-hidden`, `empty-unconnected`, `empty-no-match` | Reason, next step, exactly one figure |
| `/?state=failed` | Plain-language error and retry; no figure |
| Refresh, open in app, open on GitHub | "Not available yet" message; no request leaves the machine |

## 4. Themes, widths, keyboard

- Switch the Windows light/dark setting while the page is open: colors change live, no reload, no
  flash on a fresh load.
- Resize to 375, 768 and 1280 px: no horizontal scroll, all row fields reachable (SC-004).
- Keyboard only: Tab reaches every control; arrow keys move between tabs; the focus ring is
  visible on every control in both themes.
- Windows high-contrast (or Playwright `forcedColors: 'active'`): every state still has a label
  and an icon; borders and focus rings remain.
- Reduced motion on: no animation; the figure shows one still frame.

## 5. Automated gates

```text
npm run test:unit         # query, schema, state, contrast maths, scanners
npm run test:e2e          # inbox, states, axe in both themes, INP
npm run test:visual       # 24 baselines; update only with npm run test:visual:update
npm run perf              # LCP < 2.5 s, CLS < 0.1, TBT < 200 ms on / and /?state=empty-none
npm run sloplint          # 0 FAIL, 0 unwaived REFLEX on all seven views
```

Bundle check for the lazy figure (research R6): `npm run build` output for `/` must not grow by the
figure's size compared with the build before the figure was added; record both numbers in the PR.

## 6. Done when

`npm run verify` is green, the CI run is green including `ci-gate`, and the PR description records:
the direction picked, the Hallmark REFLEX waivers (each with a reason, none carried over from 001),
and the bundle numbers. 003 can start without changing a token (SC-009).
