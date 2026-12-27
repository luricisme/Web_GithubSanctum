# Data Model: Resolve Comments Flow

Migration `drizzle/0006_resolve_flow.sql` (generated with `npx drizzle-kit generate --name resolve_flow` after
editing `src/server/db/schema.ts`). Text columns with CHECK constraints, as in earlier features. No credential is
stored anywhere in these tables.

## resolve_runs

One Copilot fix run for one PR at one head commit.

| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| node_id | text not null | PR node id (same key as `review_runs.node_id`) |
| owner, repo, number | text, text, int | |
| kind | text | `resolve` (threads/comments) or `fix_findings`; CHECK |
| status | text default `running` | `running`, `done`, `failed`, `cancelled`; CHECK |
| failure_reason | text null | an `AiFailureReason` or `nothing_usable`, `interrupted`, `preflight`, `pr_ended`, `dirty_worktree`, `stale_head` |
| stage | text default `worktree` | `worktree`, `clone`, `asking`, `preparing`, `finishing` |
| model | text | |
| rule_set_ids | jsonb | ids used |
| no_rules | boolean | |
| instruction | text null | |
| head_oid, base_oid | text | head the run (and its worktree) used |
| target_count | int | at most 20 (CHECK) |
| proposals_kept, proposals_failed | int | |
| failed | jsonb | `[{ref, reason}]`, never model text |
| cli_version, cli_path | text null | audit fields of 005 |
| started_at, finished_at, duration_ms | | |

Index `(node_id, id desc)`. At most one `running` row per `node_id` (checked in code, as for reviews).

## resolve_proposals

| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| run_id | int FK `resolve_runs` on delete cascade | |
| node_id | text | PR node id (denormalised for lookups and cleanup) |
| ref | text | `thread:<nodeId>`, `comment:<nodeId>` or `finding:<draft_comments.id>` |
| target_kind | text | `thread`, `general`, `finding`; CHECK |
| target_path, target_line | text null, int null | where it lives (display) |
| no_change | boolean | answer was "no change needed" |
| explanation | text | one paragraph from the AI |
| reply | text | drafted reply text from the AI (before commit link) |
| edits | jsonb | validated edits `[{path, find, replace} \| {path, create}]` |
| diff | text | git-made diff text (or my edited diff); empty when `no_change` |
| diff_edited | boolean | true when I edited the diff |
| state | text | `proposed`, `approved`, `rejected`, `applied`, `apply_failed`, `pushed`, `superseded`, `out_of_date`; CHECK |
| approved_seq | int null | approval order (apply order) |
| apply_error | text null | git's reason, redacted |
| regen_of | int null FK `resolve_proposals` | previous proposal this one replaced |
| head_oid | text | head the proposal was made against |
| push_id | int null FK `resolve_pushes` | set when pushed |
| created_at, updated_at | timestamptz | |

Unique partial index: one live proposal per `(node_id, ref)` where `state <> 'superseded'`.

State transitions: `proposed` → `approved` ↔ `proposed` / `rejected`; `approved` → `applied` | `apply_failed`
(apply step); `applied` → `approved` (Back to proposals); `applied` → `pushed` (confirm push);
any live state → `out_of_date` (PR head moved); `proposed|approved|rejected` → `superseded` (regenerate creates
a new `proposed` row with `regen_of`). A `no_change` proposal is approved like any other and never applied
(no diff); it goes to the reply step on the next **Commit and push** or on **Reply without a commit**.

## resolve_pushes

| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| node_id, owner, repo, number | | |
| commit_oid | text null | null while the commit failed |
| pushed_oid | text null | set on success |
| branch | text | PR head branch |
| message | text | the confirmed commit message |
| files | jsonb | `[{path, source: 'ai' \| 'hand'}]` |
| proposal_ids | jsonb | proposals included |
| outcome | text | `pushed`, `failed`; CHECK |
| failure_reason | text null | taxonomy reason |
| at | timestamptz | |

## resolve_replies

The reply ledger (never post twice, FR-021).

| Column | Type | Notes |
|---|---|---|
| id | serial PK | |
| node_id | text | |
| proposal_id | int FK `resolve_proposals` on delete set null | |
| push_id | int null FK `resolve_pushes` | commit it links to; null for no-change replies without a push |
| target_kind | text | `thread` or `general` (findings get no reply) |
| target_id | text | thread node id or comment node id |
| body | text | final text I confirm (editable while `draft`) |
| also_resolve | boolean | thread only |
| state | text | `draft`, `sending`, `sent`, `failed`, `skipped`; CHECK |
| resolve_state | text | `none`, `pending`, `done`, `failed`, `skipped` |
| error | text null | taxonomy code of the last failure |
| github_comment_id | text null | node id of the posted comment |
| sending_at, sent_at | timestamptz null | `sending_at` is how an interrupted send is recognised |
| updated_at | timestamptz | |

Unique `(node_id, target_id, coalesce(push_id, 0))`.

## resolve_quick_checks

One row per PR (primary key `node_id`): `status` (`passed`, `failed`, `timed_out`), `output_tail` (≤ 64 KiB,
redacted), `exit_code`, `duration_ms`, `fingerprint` (hash of the worktree state it ran on), `ran_at`.

## quick_check_commands

`(owner, name, command)` with unique index on `lower(owner), lower(name)`, no foreign key
(`known_repositories` is rebuilt on every fetch; same reasoning as `linked_issue_repos`). A missing row means
no quick check.

## settings (changed)

New column `also_resolve_default boolean not null default false` (spec Assumption; Setup, Repositories scope controls).

## activity_entries (changed)

CHECK `activity_entries_kind` replaced: allowed kinds become the existing four plus `commit_pushed`,
`thread_reply`, `thread_resolved`, `pr_comment`, `quick_check`. `ActivityKind` in
`src/server/review/activity.ts` mirrors it. `source` is `proposal <id>, run <id>, <model>` (or `finding <id>`);
`detail` holds commit oid, branch, files, thread id, never comment text longer than 200 characters; `result` is
`ok` or `failed`.

## Existing data reused

- `pr_done_items` for the local done mark of a general comment (D5), set after its reply is posted.
- `draft_comments` (self-review findings) as targets; a pushed fix adds `fixed_in` to the finding's outcome via
  `finding_outcomes` (`outcome = 'fixed'` needs the CHECK widened: added to this migration; no comment text).
- `model_settings.resolve_default` for the run's default model (already exists).

## Cleanup

`src/server/review/lifecycle.ts` (when a PR is seen merged or closed, D18) also deletes this PR's rows in
`resolve_runs` (cascade to proposals), `resolve_pushes`, `resolve_replies` and `resolve_quick_checks`. The
`activity_entries` rows stay (they hold no comment text).
