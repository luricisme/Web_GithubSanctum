# Contract: Inbox states and addresses

All states are on the home page. `src/app/page.tsx` reads the `state` query parameter, parses it
with Zod (`src/lib/inbox/state.ts`) and passes `forcedState` to `InboxScreen`.

| Address | State | Renders | Figure |
|---------|-------|---------|--------|
| `/` | `ready` | Header (sample-data marker, last fetched, Refresh), tabs, toolbar, PR rows | 0 |
| `/?state=loading` | `loading` | Same header and tabs; skeleton rows with the final row height; `aria-busy="true"` on the list | 0 |
| `/?state=empty-none` | `empty-none` | Why: nothing open. Next step: refresh, or open GitHub | 1 |
| `/?state=empty-hidden` | `empty-hidden` | Why: all repositories hidden or none selected. Next step: choose repositories (notice only here) | 1 |
| `/?state=empty-unconnected` | `empty-unconnected` | Why: not connected yet. Next step: go to setup (notice only here) | 1 |
| `/?state=empty-no-match` | `empty-no-match` | Why: filter or search matches nothing. Next step: clear filters (works) | 1 |
| `/?state=failed` | `failed` | Plain-language error, what the user can do, Retry (notice only) | 0 |

## Rules

- An unknown or repeated `state` value falls back to `ready`; it never errors or redirects.
- Every state keeps the page header and the tabs, so a state is a view of the same screen, not
  another page. There is exactly one `h1` per view and one `main` landmark.
- The empty-state text is complete without the figure (it is the same markup with or without it).
- `empty-no-match` is also reached without the parameter when filters remove every row; its "clear
  filters" action then resets `InboxQuery` to defaults.
- Actions that depend on later features (Refresh, retry, choose repositories, setup, open in app,
  open on GitHub) show the "not available yet" status message and make no network request.
- No state makes a request that leaves the machine (e2e asserts zero external requests).

## Tests that exercise this contract

`tests/e2e/states.spec.ts` (each address: status 200, one `h1`, expected text, figure count 0 or 1,
no external requests), `tests/e2e/a11y.spec.ts` (axe on each view, both themes),
`tests/e2e/visual.spec.ts` (baseline per view and width), `tests/unit/state.test.ts` (parsing and
fallback).
