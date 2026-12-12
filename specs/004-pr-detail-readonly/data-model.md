# Data Model: PR Detail (Read-Only)

One migration, `drizzle/0002_pr_detail.sql`, adds four tables, one column to `pull_requests` and one
to `settings`. Definitions live in `src/server/db/schema.ts` (Drizzle); this document is the
documented schema required by Constitution XIII and extends
[the Feature 003 data model](../003-github-connection-inbox/data-model.md). Pure shapes used by the
UI live in `src/lib/pr/`.

Nothing here holds a credential. Everything in this feature is local state; none of it is ever
sent to GitHub.

## Changes to existing tables

### `pull_requests` (003) gains `activity`

| Column | Type | Rules |
|--------|------|-------|
| `activity` | jsonb, not null | Default `{"comments":[],"reviews":[],"commits":[]}`. Three arrays of ISO-8601 UTC strings: the times of comments, submitted reviews and commits that were **not made by me**, at most the newest 100 of each, ascending. Written by each fetch with the row; replaced with the table (R1). |

### `settings` (003) gains `diff_layout`

| Column | Type | Rules |
|--------|------|-------|
| `diff_layout` | text, not null | `unified` (default) or `split`. `CHECK (diff_layout in ('unified','split'))`. |

## New tables

All four are keyed by the PR's GraphQL node id (`node_id`), the same key `pull_requests` uses,
and have **no foreign key** to `pull_requests` (that table is replaced as a whole on every fetch).
Cleanup is explicit (rule P1 below).

### `pr_open_state`

What I had seen of a PR when I last opened it ("Open baseline" in the spec).

| Column | Type | Rules |
|--------|------|-------|
| `node_id` | text, PK | |
| `opened_at` | timestamptz, not null | The `loadedAt` of the data on screen at the last opening (R2). Items after it are "new" in the inbox badge. |
| `marks_since` | timestamptz, null | The `opened_at` of the previous visit; items after it, made by others, carry **New** inside the PR. `null` until the second visit. |

### `pr_viewed_files`

| Column | Type | Rules |
|--------|------|-------|
| `node_id` | text | |
| `path` | text | The file's current path in the PR (the new path for a rename). |
| `content_sha` | text | The file's blob sha at the head when marked. |
| `viewed_at` | timestamptz | |

Primary key `(node_id, path)`. A row is deleted when its `content_sha` differs from the file's
current one or the path is no longer in the PR (R7).

### `pr_done_items`

| Column | Type | Rules |
|--------|------|-------|
| `node_id` | text | |
| `item_id` | text | GraphQL id of the general comment or review. |
| `done_at` | timestamptz | |

Primary key `(node_id, item_id)`. Only general comments and review summaries can be marked; thread
comments cannot (GitHub resolves those).

### `pr_detail_cache`

The last good live load of a PR that is open and in my fetched lists (R3).

| Column | Type | Rules |
|--------|------|-------|
| `node_id` | text, PK | |
| `owner`, `repo` | text | Original case. |
| `number` | integer | |
| `head_oid` | text | Head commit of the stored data. |
| `loaded_at` | timestamptz | When GitHub was read. |
| `patches_stored` | boolean | `false` when the payload was over 8 MB and stored without patches. |
| `payload` | jsonb | The validated `PrDetail` (below). |

Index on `(lower(owner), lower(repo), number)` for the address lookup.

## Rules

- **P1 (lifecycle)**: all four tables lose a PR's rows (a) in the transaction of a fetch run with
  status `success`, for every `node_id` not in the new `pull_requests` set; (b) when a live load
  reports `MERGED` or `CLOSED`. A `partial` or `failed` run deletes nothing (R9).
- **P2 (marks need a stored PR)**: `setViewed`, `setDone` and `recordOpen` refuse a `node_id` that is
  not in `pull_requests`; a PR that is not stored holds no state (R12).
- **P3 (single writer per fact)**: `pr_open_state` is written only by `recordOpen`;
  `pr_detail_cache` and the pruning of `pr_viewed_files` and `pr_done_items` only by the detail
  loader; the other writes by their own action.
- **P4 (no secrets)**: `payload` is GitHub text and public metadata the token could read; it holds
  no token, header or URL other than `github.com` addresses (validated on write).

## View models (Zod, `src/lib/pr/schema.ts`)

### `PrDetail` (what a load returns, and what `payload` stores)

```text
PrDetail
  nodeId, owner, repo, number, title, url (github.com only)
  state: "open"            // merged/closed never reach a PrDetail (result kind not_tracked)
  isDraft, isFork
  author: login ("ghost" when GitHub has none)
  base, head: branch names;  headOid
  ci: passing | failing | pending | none;  review: approved | changes_requested | pending
  body: string               // Markdown, may be empty
  createdAt, updatedAt
  viewerLogin
  timeline: TimelineEntry[]  // time order; timelineTruncated: boolean
  files: ChangedFile[];      filesTruncated: boolean;  totals { files, additions, deletions }
  threads: ReviewThread[];   threadsTruncated: boolean
  loadedAt                   // set by the loader, not by GitHub
```

`TimelineEntry` (discriminated on `kind`):

| kind | Fields |
|------|--------|
| `comment` | `id`, `author`, `createdAt`, `body`, `url` |
| `review` | `id`, `author`, `submittedAt`, `verdict` (`approved`, `changes_requested`, `commented`, `dismissed`), `body` (may be empty), `lineComments` (count), `url` |
| `commit` | `id`, `oid`, `headline`, `author` (login, or the commit's author name when GitHub has no user), `authoredAt`, `url` |

`ChangedFile`: `path`, `previousPath` (rename only), `changeType` (`added`, `modified`, `deleted`,
`renamed`), `additions`, `deletions`, `sha`, `diff`: either `{ kind: "text", patch }` or
`{ kind: "none", reason }` with reason `binary_or_empty`, `too_large`, `not_stored` or
`renamed_only`.

`ReviewThread`: `id`, `path`, `side` (`left`, `right`), `line` / `startLine` (current, null when
outdated), `originalLine`, `isResolved`, `isOutdated`, `resolvedBy` (login, null), `diffHunk`,
`comments[]` (`id`, `author`, `createdAt`, `body`, `url`), `commentsTotal` (above 50 means
truncated, shown as "N more on GitHub").

Derived thread state, one word per thread: `outdated` wins over `resolved` wins over
`unresolved` (an outdated thread that is also resolved shows both labels; the filter treats it as
resolved).

### Page results (`PrPageResult`, in `src/lib/pr/schema.ts`)

| Result | Meaning | Carries |
|--------|---------|---------|
| `ready` | Live load succeeded | `detail`, `tracked`, `marks`, `newSince`, `loadedAt` |
| `ready_stored` | Live load failed, stored copy shown | `detail`, `marks`, `reason` (error code), `loadedAt`, `retryAt` |
| `not_tracked` | PR is merged or closed | `state`, `url` (when known) |
| `error` | Live load failed, no stored copy | `code`, `retryAt` |
| `invalid_address` | Owner, repo or number fail validation | none |

`marks`: `{ viewed: { [path]: true }, done: { [itemId]: true } }`, empty when `tracked` is false.
`newSince`: the `marks_since` time or `null`; an item is **New** when it is later than it and not
by `viewerLogin`.

### Inbox row addition (`src/lib/inbox/schema.ts`)

`InboxRow.newActivity`: `{ comments: number, reviews: number, commits: number }` with each count
capped at 100 (shown "100+"), all zero when there is no `pr_open_state` row. The label list stays
`draft`, `changed_since_my_review`; the badge is separate from labels because it has counts. The
sample data from 002 gains `newActivity` so the sample views keep working.

### Panel entries (`src/lib/pr/panel.ts`)

`PanelEntry`: `id`, `kind` (`thread`, `general`), `where` (`path:line` or `General`), `author`,
`excerpt` (first 120 characters, plain), `replies`, `state` (`unresolved`, `resolved`, `outdated`,
`done`), `isNew`, `target` (the element id to jump to), `tab` (`files` or `conversation`).
Filter `unresolved` keeps `state === "unresolved"` (threads) and general entries not marked done;
`all` keeps everything. Default by the PR's list: `mine` → `unresolved`, `review` → `all` (spec
FR-015); a PR not in my lists uses `all`.

## State transitions

```text
PR in my lists (open) ──first opening──▶ pr_open_state(opened_at, marks_since=null)
        │                                   │ later visit (> 30 min since opened_at)
        │                                   ▼
        │                          marks_since := previous opened_at; opened_at := loadedAt
        │                                   │ same visit (reload, Refresh): opened_at := loadedAt only
        ▼
successful fetch, PR absent  ───────▶  all four tables lose the PR
live load says MERGED/CLOSED ───────▶  all four tables lose the PR; page shows not_tracked
live load, file sha changed  ───────▶  that file's viewed row deleted
```
