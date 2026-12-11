# Data Model: GitHub Connection and PR Inbox

One migration, `drizzle/0001_inbox.sql`, adds five tables to the baseline `app_meta`. Definitions
live in `src/server/db/schema.ts` (Drizzle); this document is the documented schema required by
Constitution XIII. Pure shapes used by the UI live in `src/lib/inbox/` and `src/lib/settings/`.

The GitHub token is **not** in the database. Nothing here holds a credential.

## Tables

### `settings` (exactly one row)

| Column | Type | Rules |
|--------|------|-------|
| `id` | smallint, PK | Always `1` (`CHECK (id = 1)`). The row is created with defaults on first start. |
| `repo_scope` | text | `all_except_hidden` (default) or `only_selected`. |
| `keep_reviewed` | boolean | Default `true` (spec: Keep reviewed PRs with new changes). |
| `repos_folder` | text, null | Absolute path validated on save; `null` until set. |
| `fetch_time` | text | `HH:MM`, 24 h, local time; default `06:00`. `CHECK (fetch_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`. |
| `autostart` | boolean | Default `true`. Mirrors the intent; the registry value is the fact (see below). |
| `open_browser` | boolean | Default `false`. Open the inbox in the default browser at sign-in; meaningful only while `autostart` is true. Mirrors the intent; whether the registry command carries `-OpenBrowser` is the fact. |
| `notifications` | boolean | Default `true`. |
| `updated_at` | timestamptz | Set on every change. |

Creating the row (insert-if-absent) is the "first run" signal that applies the default sign-in
start once ([contracts/background-service.md](./contracts/background-service.md)).

### `scope_rules`

One row per hidden or selected repository or organisation. Both kinds are kept when the mode is
switched, so switching back restores the earlier choice.

| Column | Type | Rules |
|--------|------|-------|
| `id` | serial, PK | |
| `kind` | text | `hidden` or `selected`. |
| `owner` | text | GitHub login of the organisation or user; stored lower-case; pattern `^[a-z0-9](?:[a-z0-9-]{0,38})$`. |
| `name` | text | Repository name, lower-case, pattern `^[a-z0-9._-]{1,100}$`; **empty string means the whole owner**. |
| `created_at` | timestamptz | |

Unique on `(kind, owner, name)`.

### `known_repositories`

Every repository the token can access, refreshed by each fetch (spec FR-017). Used for the picker;
not the source of inbox rows.

| Column | Type | Rules |
|--------|------|-------|
| `owner`, `name` | text | Original case for display. Unique on `(lower(owner), lower(name))`. |
| `is_private` | boolean | Shown as a text marker in the picker. |
| `is_archived` | boolean | Archived repositories are listed but marked. |
| `last_seen_at` | timestamptz | Time of the run that listed it. |

Replaced as a whole by a run whose repository listing succeeded; left as is when it failed.

### `pull_requests`

The state of each PR from the last successful or partial fetch. Replaced as a whole, in one
transaction, by each such run.

| Column | Type | Rules |
|--------|------|-------|
| `list` | text | `mine` or `review`. |
| `node_id` | text | GitHub's global PR id. Primary key is `(list, node_id)`. |
| `review_reason` | text, null | Only on `review`: `requested` (my or my team's review requested) or `reviewed_changed` (I reviewed; new commits since). `requested` wins when both apply. |
| `owner`, `repo` | text | From `nameWithOwner`; original case. |
| `number` | integer | ≥ 1. |
| `title` | text | 1 to 300 characters; stored as received, shown as plain text. |
| `url` | text | Validated as `https://github.com/...` before storing; the UI never renders another scheme. |
| `author_login` | text | |
| `head_ref`, `base_ref` | text | Branch names, any length. |
| `is_draft` | boolean | |
| `ci_state` | text | `passing`, `failing`, `pending`, `none`. |
| `review_state` | text | `approved`, `changes_requested`, `pending`. |
| `unresolved_threads` | integer | ≥ 0. |
| `changed_files`, `additions`, `deletions` | integer | ≥ 0. |
| `comments_count`, `reviews_count` | integer | ≥ 0; used only to count what is new at the next fetch. |
| `updated_at` | timestamptz | GitHub's `updatedAt`. |
| `run_id` | integer | The run that stored it (FK `fetch_runs.id`, `ON DELETE CASCADE`). |

Indexes: `(list, updated_at DESC)`; `(lower(owner), lower(repo))`.

### `fetch_runs`

One row per fetch attempt (kept; the latest rows drive the UI; rows older than 90 days are deleted
at each successful run).

| Column | Type | Rules |
|--------|------|-------|
| `id` | serial, PK | |
| `trigger` | text | `scheduled`, `catch_up` or `manual`. |
| `scheduled_for` | timestamptz, null | The scheduled instant a `scheduled`/`catch_up` run answers. Unique where not null, so an instant is attempted once. |
| `started_at`, `finished_at` | timestamptz | `finished_at` is null while running. |
| `status` | text | `running`, `success`, `partial`, `failed`. |
| `error_code` | text, null | One code from the failure vocabulary (research R14); never a raw message. |
| `retry_at` | timestamptz, null | For `rate_limited`. |
| `failures` | jsonb | `{ "ssoOrganizations": string[], "notes": string[] }`; notes are codes, not text from GitHub. |
| `new_counts` | jsonb, null | `{ "reviewRequests": n, "newComments": n, "newReviews": n }` after scope filtering. |
| `notification` | text | `not_applicable` (default), `sent`, `skipped_off`, `skipped_baseline`, `skipped_none`, `failed`. |

Partial unique index `fetch_runs_one_running` on `((true)) WHERE status = 'running'` makes "one fetch
at a time" a database fact (spec FR-012). Any `running` row older than 10 minutes is set to `failed`
with `unknown` (the process died), at app start and at every scheduler heartbeat. A run that is
still alive is bounded by a 5-minute deadline, after which it finishes as `failed` with `network`, so
a hung fetch can never hold the `running` slot.

### `app_meta` (existing)

Unchanged.

## State transitions: `fetch_runs.status`

```text
(insert) running ──► success    all searches and the repository listing completed
                 ├─► partial    data stored, but some organisations or a result cap were reported
                 └─► failed     nothing stored; previous pull_requests rows stay
```

`success` and `partial` replace `pull_requests` (and `known_repositories` when its listing worked).
`failed` changes nothing but the run row. A `running` row is never left behind by a normal exit.

## Derived rules (no table)

- **Last good fetch**: `max(finished_at)` over `success`/`partial` runs. "Baseline exists" is
  "at least one such run before this one" and gates notifications (spec FR-020).
- **Visible rows** for the inbox = `pull_requests` filtered by:
  1. scope: mode `all_except_hidden` → drop rows whose repository or owner has a `hidden` rule;
     mode `only_selected` → keep only rows whose repository or owner has a `selected` rule (none →
     empty list, state `empty-hidden`);
  2. `keep_reviewed = false` → drop `review` rows with `review_reason = 'reviewed_changed'`;
  3. the `changed_since_my_review` label is shown on exactly those `reviewed_changed` rows.
- **New items for the notification** (computed inside the replacing transaction, before the old rows
  are deleted, then scope-filtered with the same rules):
  `reviewRequests` = `review` rows with reason `requested` whose `node_id` was not a `requested`
  row before; `newComments` = Σ max(0, `comments_count` − previous) over `mine` rows that existed
  before; `newReviews` = Σ max(0, `reviews_count` − previous) likewise. A PR that did not exist
  before contributes only to `reviewRequests`. No baseline means all counts are not computed and
  `notification = skipped_baseline`.
- **Next scheduled instant** and **due** are pure functions of `fetch_time`, `now`, the last good
  fetch and the recorded `scheduled_for` values (`src/lib/settings/schedule.ts`).
- **Clone status** of a repository is computed on demand from the repos folder (research R13), not
  stored.
- **Autostart fact**: whether the registry value exists, read with `reg query`; the `autostart`
  column is the user's intent and is reconciled on the Schedule page (differences are shown).

## View models (in memory, `src/lib/inbox/schema.ts`)

`InboxRow` extends the 002 `SamplePr` shape with: `url`, `updatedLabel` (relative text),
`updatedExact` (full date and time), `reviewReason`, and drops the `new` label (feature 004).
Labels: `draft` iff `is_draft`; `changed_since_my_review` iff `reviewReason = reviewed_changed`.
Validation reuses the 002 Zod rules and adds: `url` must parse as `https://github.com/...`.

`InboxView` is defined in [contracts/inbox-data-and-states.md](./contracts/inbox-data-and-states.md).
