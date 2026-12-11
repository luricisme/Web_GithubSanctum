# Contract: PR detail data, results and actions

How the detail page gets its data, the results it can show, and the server actions that write the
local marks. UI behaviour is in [pr-detail-ui.md](./pr-detail-ui.md); tables are in
[data-model.md](../data-model.md).

## Route

`/pr/[owner]/[repo]/[number]`, optional `?tab=conversation|files` (default `conversation`;
anything else is treated as `conversation`). `page.tsx` is a server component that awaits
`connection()` first (request-time data, as `/` does) and reads params through `PageProps`.
Address checks: `owner` and `repo` against the patterns in
[github-operations.md](./github-operations.md), `number` a positive integer; otherwise the page
renders `invalid_address` and makes no database or GitHub call. The route is read-only: a `GET`
changes nothing (the only write after a view is `recordOpen`, R2).

Owner and repo are matched case-insensitively against stored rows; the page shows the stored
spelling. The inbox link goes to the stored spelling and sets `prefetch={false}`.

## Loader: `loadPrPage(ref, deps)` (`src/server/pr/load.ts`)

Order of work, with the rule that decides each step:

1. **Stored row** (database only): `pull_requests` by `(lower(owner), lower(repo), number)`. Gives
   `nodeId`, `list`, and the header fields for the first paint. A database failure → the existing
   `service-down` wording (`database_unavailable`); the page then loads live without marks.
2. **Token**: no token → `error { code: "not_connected" }`.
3. **Live load**: `fetchPrDetail(client, ref)` inside the page's `<Suspense>`.
4. **Result handling**:

| Live outcome | Action | Page result |
|--------------|--------|-------------|
| `open` and the PR has a stored row | upsert `pr_detail_cache`; prune viewed marks by file `sha`; prune done marks whose item no longer exists; read marks and `marks_since` | `ready` (`tracked: true`) |
| `open` and no stored row | nothing is written | `ready` (`tracked: false`, empty marks) |
| `ended` (`merged`/`closed`) | delete the PR's rows from the four tables if a stored row exists (P1b) | `not_tracked` |
| `pr_not_found` | if a stored row exists it is left for the next fetch to remove | `error { code: "pr_not_found" }` |
| `rate_limited`, `network`, `github_unavailable`, `unknown` and a cached copy | none | `ready_stored` (reason code, `retryAt` for a rate limit) |
| same errors, no cached copy | none | `error` |
| `token_rejected`, `sso_required` | none; a stored copy is **not** shown | `error` |

   `marksSince` in a `ready` result is what `recordOpen` is about to store (`nextOpenState` applied to
   the stored baseline and this load's `loadedAt`), so the **New** markers show on the load that
   opens the PR and not only on the next one; a stored copy shows the stored `marks_since`.
5. `partial` codes from the load (SSO) are attached to `ready` and shown with the existing
   "partial" notice wording.

Errors are logged with `logSafe(code)` only. The loader takes its dependencies (`getClient`,
`fetchPrDetail`, `now`, database handle) as one object so integration tests can replace them,
exactly as `FetchDeps` does in 003.

## `PrPageView` (server → client components)

Plain, serialisable, Zod-validated at the boundary. It adds to `PrDetail` only what is computed
on the server so that server and client markup match: pre-worded times (`formatRelative`,
`formatExactDate` from the injected clock), `isNew` per item, the panel entries, the default panel
filter, the Markdown **not** (Markdown is rendered by server components and passed as React
children, never as strings to a client component), and the working state of each local mark.

New-item rule: an item is `isNew` iff `marks_since` is set, the item's time is after it, and the
item's author login differs from `viewerLogin` (case-insensitive). Commits use the author login,
falling back to "not mine".

## Server actions (`src/app/pr/actions.ts`)

All validate their input with Zod, return a small discriminated result (`{ ok: true }` or
`{ ok: false, code }` with a plain-words reason), never throw to the client, and write only to the
local database. None touches GitHub.

| Action | Input | Effect | Refuses when |
|--------|-------|--------|--------------|
| `recordOpen` | `{ nodeId, loadedAt }` | R2: set `opened_at`, maybe `marks_since` | `nodeId` not in `pull_requests`; `loadedAt` not a time within the last 24 h or in the future by more than 1 min |
| `setViewed` | `{ nodeId, path, viewed }` | insert or delete the `pr_viewed_files` row with the file's cached `sha` | `nodeId` not stored; `path` not in the cached file list |
| `setDone` | `{ nodeId, itemId, done }` | insert or delete the `pr_done_items` row | `nodeId` not stored; `itemId` not a general comment or review in the cached timeline |
| `setDiffLayout` | `{ layout }` | update `settings.diff_layout` | not `unified`/`split` |

`recordOpen` is the only action called without a click; the client calls it once when the page
has mounted and the live data (not a stored copy) is on screen. It is **not** called for a
`ready_stored` view: reading an old copy must not count as having seen newer activity.

## Inbox changes

- **The inbox query lives in the address** (spec FR-001: back to the inbox keeps tab, filters,
  search and sort). `InboxScreen` still holds the query in state, but initialises it from the
  address and mirrors every change into it with `history.replaceState`, using the keys `tab`
  (`mine` | `review`), `repo` (`owner/name`), `q` (search text, at most 100 characters), `sort`
  (`oldest`; absent means newest) and `drafts` (`hide`; absent means shown), omitting any value
  equal to its default. `src/lib/inbox/query-string.ts` parses (Zod, unknown keys and bad values
  ignored) and serialises; the home page passes the parsed query to `InboxScreen` as
  `initialQuery`, so server and client first render match. `?state=` and `?notice=` keep working.
- The row's PR address is `/pr/<owner>/<repo>/<number>?back=<the inbox query string, encoded>`.
  The PR header's back link rebuilds `/` + the `back` value after re-parsing it with the same
  parser (a `back` that does not parse is ignored and the link is plain `/`), so it can never carry
  anything but those five keys. The browser's Back button also works, because the inbox address
  holds the query.
- `loadInboxView` reads `pr_open_state` and each row's `activity` and fills `newActivity`
  (counts of times later than `opened_at`, capped at 100). No `pr_open_state` row → zeros.
- A PR deleted by P1 has no `pr_open_state` row, so a PR that comes back later starts again as
  "never opened".
- The row's "Open in app" becomes a real link to the PR address; the "not available yet" notice and
  the `notify` callback are removed.
- The notification logic of 003 (`computeNewItems`) is unchanged and does not read `activity`.

## Fetch-run change

`replaceInbox` gains a `complete: boolean` input (the run's status is `success`). When true it
runs the cleanup of P1(a) in the same transaction, after the new rows are inserted:

```text
DELETE FROM pr_detail_cache, pr_open_state, pr_viewed_files, pr_done_items
 WHERE node_id NOT IN (SELECT node_id FROM pull_requests)
```

so a failure anywhere leaves the old data intact (spec FR-021, 003 FR-011).

## Errors and copy (`src/lib/inbox/messages.ts`)

`ERROR_CODES` gains `pr_not_found`. Copy:

- `pr_not_found`: "This pull request cannot be found, or your token cannot read it." Next: "Check
  the address, or open the pull request on GitHub."

The `not_tracked` message is its own copy, not an error code: "This pull request is merged or
closed, so the app no longer tracks it." Next: "Open it on GitHub, or go back to the inbox."
The stored-copy notice reuses `network`, `rate_limited` and the other codes' sentences and appends
"Showing what was loaded at <time>; it may be out of date."

## Tests for this contract

- Unit: new-item rule; inbox query-string parse and serialise (defaults omitted, hostile values
  ignored, round trip); panel entry derivation and both filters; default filter by list; address
  validation; copy for every code; `activity` counting against `opened_at` (cap at 100, mine
  excluded is done at fetch, so here only the time comparison).
- Integration (real PostgreSQL): loader table above row by row, and the loader never writes
  `pr_open_state` (a render, prefetch or second tab is not an opening); `recordOpen` first / same visit /
  new visit / refused; viewed prune by `sha` and by missing path; done prune; P1(a) only on
  `success`, nothing on `partial` or `failed`, atomic with a forced mid-transaction error; P1(b) on
  `MERGED`; actions refuse unstored PRs and unknown paths and ids; migration applies once and a
  second run changes nothing; stored copy over 8 MB drops patches; `setDiffLayout`.
