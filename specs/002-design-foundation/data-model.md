# Data Model: Design Foundation

No database table is added and nothing is persisted. These are the in-memory shapes the feature
defines. Types live in `src/lib/inbox/`; the token catalog lives in `src/styles/tokens.css` and is
described in [contracts/tokens.md](./contracts/tokens.md).

## SamplePr

One fictional pull request. Defined by a Zod schema in `schema.ts` (003 maps real GitHub data onto
the same shape). Fields come from product brief 6.1 and spec FR-014.

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | Unique across both tabs. |
| `tab` | `"mine" \| "review"` | Decides the tab the PR appears on. |
| `title` | string | 1–300 chars. Long values are truncated visually only. |
| `number` | integer | ≥ 1. |
| `repository` | `{ owner: string, name: string }` | Both non-empty. |
| `author` | `{ login: string }` | Shown on the `review` tab only (spec scenario 3). |
| `branch` | `{ head: string, base: string }` | Long names allowed. |
| `isDraft` | boolean | |
| `ci` | `"passing" \| "failing" \| "pending" \| "none"` | `none` = no checks. |
| `review` | `"approved" \| "changes_requested" \| "pending"` | |
| `labels` | array of `"draft" \| "new" \| "changed_since_my_review"` | At most one of each; `draft` iff `isDraft`. `changed_since_my_review` only on the `review` tab; `new` on either tab. |
| `unresolvedThreads` | integer | ≥ 0; shown on the `mine` tab. At least one value ≥ 100 is covered. |
| `changedFiles` | integer | ≥ 0; shown on the `review` tab. At least one value ≥ 300. |
| `additions`, `deletions` | integer | ≥ 0; shown on the `review` tab. At least one pair ≥ 10,000 / 9,000. |
| `updatedOffsetMinutes` | integer | ≥ 0; minutes before `SAMPLE_NOW`. |

**Validation rules**: `labels` contains `draft` exactly when `isDraft` is true. Every `ci`,
`review` and label value appears at least once in the set, and each tab has at least 12 items
(checked by a unit test, spec FR-017). The set includes: a title of at least 120 characters, a
repository name of at least 40 characters, a branch of at least 60 characters, a large thread count (≥ 100), a PR with `ci: "none"`, and a row that carries all three labels.

**Constants**: `SAMPLE_NOW` (an ISO timestamp, fixed). Relative text ("3 h ago") is derived from
`SAMPLE_NOW − offset`; the exact timestamp is available on hover, focus and to assistive technology
(FR-021).

## InboxState

The screen state, a closed set. Defined in `state.ts` and parsed from the `state` query parameter
([contracts/inbox-states.md](./contracts/inbox-states.md)).

| Value | Meaning | Figure |
|-------|---------|--------|
| `ready` | Populated list (default; also the state when no parameter is given) | no |
| `loading` | Fetch in progress; skeleton rows reserve the final layout | no |
| `empty-none` | Nothing open | yes |
| `empty-hidden` | All repositories hidden, or none selected | yes |
| `empty-unconnected` | Not connected to GitHub yet | yes |
| `empty-no-match` | Filter or search matches nothing | yes |
| `failed` | Fetch failed | no (spec assumption) |

**Transitions**: none in this feature. The parameter forces a state; `ready` becomes
`empty-no-match` by itself when filters remove every row (a derived state, not forced). 003
replaces forcing with real transitions (`loading → ready | empty-* | failed`).

## InboxQuery

The user's view settings on one screen. React state in `InboxScreen`, not persisted. Matches spec
FR-015 exactly: filter by repository, search by title or number, sort by last updated, hide drafts.

| Field | Type | Default |
|-------|------|---------|
| `tab` | `"mine" \| "review"` | `"mine"` |
| `repository` | string \| `"all"` | `"all"` (options are the repositories present on the current tab) |
| `search` | string | `""` (matches title or PR number; `#42` and `42` both match; case-insensitive) |
| `sortDirection` | `"newest" \| "oldest"` | `"newest"` (by last updated) |
| `hideDrafts` | boolean | `false` |

**Behaviour** (`query.ts`, pure and unit-tested): filters combine with AND; sort is stable (ties keep
sample order); the result for a tab never contains PRs of the other tab; an empty result with
a non-default query yields the derived `empty-no-match`.

## SemanticRole

A named design purpose, defined in `tokens.css` (values) and `contrast-pairs.json` (which pairs
are checked). Not a TypeScript type.

| Group | Roles |
|-------|-------|
| Source | `source-github`, `source-ai`, `source-mine` |
| Diff | `diff-add`, `diff-remove`, `diff-context`, `diff-highlight` |
| CI | `ci-passing`, `ci-failing`, `ci-pending`, `ci-none` |
| Review | `review-approved`, `review-changes`, `review-pending` |
| Label | `label-draft`, `label-new`, `label-changed` |
| Other | `destructive` |

Each role has a *mark* color (`--color-<role>`) and a *tint* color (`--color-<role>-bg`); a role is
valid when mark-on-tint, mark-on-paper and (where text) ink-on-tint pass the contrast check in
both themes. Meaning is also carried by an icon and a text label, never by color alone.

## LockedSystem (`design.md`)

A file, not a runtime object. Holds: the direction picked (genre, theme, axes), the token roles
with values as of the lock, controls, motion character, and exports. Written by Hallmark from
`tokens.css`; after the lock, tokens change only through a dedicated spec (constitution III).
