# Contract: Inbox data, states and refresh

Extends [`specs/002-design-foundation/contracts/inbox-states.md`](../../002-design-foundation/contracts/inbox-states.md).
Everything not mentioned here is unchanged from 002.

## `InboxView` (server → client)

`loadInboxView(forced?: InboxState)` in `src/server/inbox/view.ts` returns a JSON-serialisable value
(types in `src/lib/inbox/schema.ts`, validated by Zod in tests):

```ts
type InboxView = {
  state: InboxState;                  // see derivation below
  rows: InboxRow[];                   // visible rows of both lists, already scope-filtered
  repositories: { mine: string[]; review: string[] };  // owner/name for the repository filter
  lastFetch: null | {
    finishedAt: string;               // ISO
    finishedLabel: string;            // "Today 06:00"
    status: "success" | "partial" | "failed";
    errorCode: ErrorCode | null;
    retryAt: string | null;
  };
  notice: null | { kind: "out_of_date" | "partial" | "rate_limited"; code: ErrorCode; text: string; retryAt: string | null };
  links: { connections: string; repositories: string; schedule: string };  // "/setup/…" paths
  running: boolean;
};
```

`InboxRow` is the 002 row plus `url`, `updatedLabel`, `updatedExact`, `reviewReason` (data-model.md). Times
come from `now()` on the server, so client and server markup match and baselines are stable.

## State derivation (first match wins)

| # | Condition | `state` | Figure |
|---|-----------|---------|--------|
| 0 | `?state=` is a valid forced value | that value (rows empty except for `ready`) | per 002; `service-down` none |
| 1 | `DATABASE_URL` missing or the database cannot be reached | `service-down` | 0 |
| 2 | No `GITHUB_TOKEN`, or the last run failed with `token_rejected` / `missing_scope` / `fine_grained_token` and nothing is stored | `empty-unconnected` | 1 |
| 3 | A run is `running` and no row has ever been stored | `loading` | 0 |
| 4 | The last run `failed` and nothing is stored | `failed` | 0 |
| 5 | Scope shows no repository (mode `only_selected` with no selection, or every known repository hidden) | `empty-hidden` | 1 |
| 6 | Stored data exists but no visible row in either list | `empty-none` | 1 |
| 7 | Otherwise | `ready` (client may derive `empty-no-match` from filters, as in 002) | 0 |

`ready` with data and a failed or partial last run adds a `notice` (rows stay). Rule 5 looks at
`known_repositories` versus rules, not at fetched PRs, so "everything hidden" is explained as such even
when PRs exist.

New forced state: `?state=service-down` ("The local service is not running": names what is missing,
the `.env` file or the database, and how to start it; one action, **Show how to start**, which links to
`/setup/schedule`; no figure; no connection string or stack trace). The six existing forced addresses are
unchanged. An unknown value still falls back to normal derivation, never an error.

## Copy and next steps (each state, plain words)

| State | Title | Next step (link) |
|-------|-------|------------------|
| `empty-unconnected` | Not connected to GitHub yet | **Go to Connections** → `/setup/connections` |
| `empty-hidden` | No repositories selected | **Choose repositories** → `/setup/repositories` |
| `empty-none` | No open pull requests | **Refresh**; **Open GitHub** (new tab) |
| `failed` | Could not load pull requests | **Retry** (calls Refresh); the reason sentence from the failure vocabulary |
| `service-down` | The local service is not running | **Show how to start** → `/setup/schedule` |
| notice `out_of_date` | "Showing the fetch from <time>. The latest fetch failed: <reason>." | **Retry** |
| notice `partial` | "Some organisations could not be fetched: <names>. Authorise your token for them on GitHub." | link to Connections |
| notice `rate_limited` | "GitHub's request limit is reached. You can fetch again after <time>." | Refresh disabled until then |

Actions that were "not available yet" in 002 now work, except **open in app** (feature 004), which stays
visible and shows the notice "Not available yet". **Open on GitHub** is a real link
(`target="_blank" rel="noopener noreferrer"`) rendered only for URLs that start with `https://github.com/`.

## Refresh protocol

- `startRefresh()` (server action, `src/app/actions.ts`) returns one of
  `{ status: "started" | "already_running" }`, `{ status: "rate_limited", retryAt }`,
  `{ status: "not_connected" }`. It inserts the `running` row (the unique partial index decides who wins),
  then runs the fetch without awaiting it. It never starts an AI run and performs only the reads in
  [github-operations.md](./github-operations.md).
- `GET /api/fetch/status` (route handler, read-only, no parameters) returns
  `{ running: boolean, lastFinishedAt: string | null, status: string | null, errorCode: string | null, retryAt: string | null }`.
  No other field; no run internals, no counts, no names. `Cache-Control: no-store`.
- `RefreshButton` (client): on press calls the action; while `running` it is disabled with the label
  "Fetching…" and a polite `role="status"` line; polls the route every 1.5 s; at `running: false` calls
  `router.refresh()` and announces "Updated <time>" or the failure sentence. It stops polling after 120 s
  and says the fetch is taking long.

## Tests that exercise this contract

`tests/unit/state.test.ts` (extended: new value, fallback), `tests/unit/inbox-view.test.ts` (derivation
table, scope filter, labels, notice rules, no `new` label), `tests/integration/fetch-run.test.ts`
(single flight, atomic replace, failed run keeps rows), `tests/e2e/inbox.spec.ts` (rows match the seeded
fixture, Refresh flow against the fixture server, each state by condition and by address),
`tests/e2e/states.spec.ts` (addresses incl. `service-down`), `a11y.spec.ts`, `visual.spec.ts`.
