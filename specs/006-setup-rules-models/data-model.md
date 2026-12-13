# Data Model: Setup: Rule Sets and Models

One migration, `drizzle/0003_rules_models.sql`, adds four tables. Definitions live in
`src/server/db/schema.ts` (Drizzle); this document is the documented schema required by
Constitution XIII and extends [the Feature 003 data model](../003-github-connection-inbox/data-model.md)
and [the Feature 004 data model](../004-pr-detail-readonly/data-model.md). Pure shapes and limits live
in `src/lib/rules/` and `src/lib/models/`. Nothing here holds a credential, and none of it is ever
sent to GitHub.

## Tables

### `rule_sets`

| Column | Type | Rules |
|--------|------|-------|
| `id` | serial, PK | Row order is list order (no reordering in v1). |
| `name` | text, not null | 1 to 80 characters after trimming. `UNIQUE (lower(name))`. |
| `enabled` | boolean, not null | Default true. |
| `scope` | text, not null | `all` (default) or `selected`. `CHECK (scope in ('all','selected'))`. |
| `version` | integer, not null | Default 1; every update does `version = version + 1` where `version = :expected`. |
| `created_at`, `updated_at` | timestamptz, not null | Default now. |

Rule P1: a set whose `scope` is `selected` has at least one `rule_set_repos` row. This is enforced
in the store (one transaction), not by a constraint, because switching scope and replacing the list
happen together.

### `rule_set_repos`

| Column | Type | Rules |
|--------|------|-------|
| `rule_set_id` | integer, not null | FK to `rule_sets(id)` `ON DELETE CASCADE`. |
| `owner` | text, not null | As typed or chosen, compared ignoring case. |
| `name` | text, not null | A repository name, never empty (repositories only, not whole owners). |

`UNIQUE (rule_set_id, lower(owner), lower(name))`. At most 200 rows per set. Kept even when the
repository disappears from `known_repositories`; the page marks such a row "not currently seen"
(joined at read time, not stored).

### `rules`

| Column | Type | Rules |
|--------|------|-------|
| `id` | serial, PK | Order within a set is `id`. |
| `rule_set_id` | integer, not null | FK to `rule_sets(id)` `ON DELETE CASCADE`. Index on `(rule_set_id, id)`. |
| `title` | text, not null | 1 to 120 characters, one line. Duplicates are allowed. |
| `severity` | text, not null | `CHECK (severity in ('blocker','major','minor','nit'))`. |
| `rationale` | text, not null | Default empty, at most 2000 characters, LF line endings. |
| `file_scope` | jsonb, not null | Array of 0 to 20 normalised patterns, default `[]` (empty means all files). |
| `good_example` | text, null | At most 2000 characters; null when absent (an empty value is stored as null). |
| `bad_example` | text, null | Same. |
| `version` | integer, not null | As in `rule_sets`. |
| `created_at`, `updated_at` | timestamptz, not null | Default now. |

At most 100 rules per set (checked by the store inside the insert transaction).

### `model_settings`

Exactly one row (`id = 1`), created with defaults on first use, like `settings` in 003.

| Column | Type | Rules |
|--------|------|-------|
| `id` | smallint, PK | Default 1; `CHECK (id = 1)`. |
| `ticked` | jsonb, not null | Array of model ids shown in the run panel, default `[]`. Each id matches `MODEL_NAME` (005). |
| `review_default` | text, null | `CHECK (review_default is null or ticked ? review_default)`. |
| `resolve_default` | text, null | Same check. |
| `last_list` | jsonb, null | The last good list: `ModelInfo[]` (id, name, description, usage, enabled) plus `currentModelId` and `skipped`. Null until the first read. |
| `listed_at` | timestamptz, null | When `last_list` was read. |
| `updated_at` | timestamptz, not null | |

Unticking a model that is a default is refused by the action with a message (the user picks
another default first); the `CHECK` is the backstop.

## Derived shapes (not stored)

- **EffectiveRules** (per repository): `{ used: { set, rules[] }[], leftOut: { set, reason: 'off' | 'other_repositories' }[], conflicts: Conflict[] }`.
- **Conflict**: `{ kind: 'duplicate' | 'severity_conflict', a: RuleRef, b: RuleRef }`, `RuleRef` = set id, rule id, title, severity.
- **ModelRow** (page): `{ model, ticked, status: 'ok' | 'no_longer_offered' | 'not_enabled', isCurrent, label: 'auto' | 'custom' | null }`. A custom-provider model is recognised by the usage class and name Copilot reports; when it cannot be told, no label is shown.
- **Starter set**: `{ key, name, description, rules[] }` as data in `src/lib/rules/starters.ts`; never stored until added.

## Lifecycle and rules

- Create set: enabled, scope `all`, no rules. Duplicate: one transaction copies the set and its
  rules and repositories under `Name (copy)` (`Name (copy 2)` and so on until unique); version 1.
- Delete set: cascades. A deleted set that another tab still shows answers "no longer exists".
- Import and starter add: one transaction creates the set and all rules, or nothing.
- Model list read: only `last_list`, `listed_at` change; ticks and defaults never change on a read.
- Rule P2: no state is ever derived from rule text (no stats here; feature 009).

## Migration notes

`0003_rules_models` only creates tables and indexes; it changes no existing table, so applying it
twice (drizzle's journal) and applying it to a database that already holds 003 and 004 data is safe.
The `?` operator in the `CHECK` is written as `jsonb_exists(ticked, review_default)` in the SQL so
the driver never reads it as a parameter marker.
