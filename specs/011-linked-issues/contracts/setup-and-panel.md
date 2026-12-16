# Contract: Setup (Connections, Repositories) and the run panel

Builds on `specs/003-github-connection-inbox/contracts/setup-page.md` and
`specs/007-ai-review-line-comments/contracts/review-actions.md`. Visual rules are the existing ones; this file
lists only what is added.

## Setup → Connections: the Jira row

A fourth row after Copilot CLI, with its own `Suspense` boundary and skeleton, built like `GithubRow`
(`src/app/setup/connections/page.tsx`): `await connection()`, `checkJira()`, `ConnectionRow title="Jira"`.

| `JiraStatus` | Row detail sentence (from `jiraText()` in `src/lib/issues/status.ts`, which returns the `RowText` of the other rows: word, tone, detail, fix) | Extra |
|---|---|---|
| `connected`, zephyr `ready` | "Connected as {displayName}. Zephyr test steps are included." | |
| `connected`, zephyr `not_configured` | "Connected as {displayName}. Zephyr test steps are not included (no Zephyr values)." | |
| `not_configured` | "Not connected. Missing in the .env file: {NAMES}." | `JiraSteps` list, like `TokenSteps`: where the file is, which names to add, "restart the app, then press Check again" |
| `rejected` | "Jira did not accept the account email and API token." | same steps |
| `unreachable` | "Jira could not be reached." | existing "Check again" button (the section's own) |

Only names of variables and the display name appear; never a value. The section's existing **Check again**
button re-runs all rows (no new control). `display name` is passed through `visibleEscapes()` (as logins are).
The intro line of the section stays; no new copy is needed beyond the row.

## Setup → Repositories: the checkbox

In `RepoPicker`, each repository row gets, after its badges and PR count, a `Checkbox` with the visible label
**Fetch linked Jira issues** (`Label htmlFor`, visible at every width; at 375px it wraps under the name).

| State | Behaviour |
|---|---|
| Jira connected | enabled; reflects `linked_issue_repos`; a change calls `setLinkedIssues` |
| Jira values missing | disabled; shows its stored state (unticked if never ticked); a short line under the label, linked by `aria-describedby`: "Connect Jira in Setup → Connections first." with a link to `/setup/connections` |
| Jira values later removed from `.env` while the row is ticked | stays ticked, disabled, same line (spec edge case and FR-003); runs behave as off (`jiraReady()`); a rejected login is shown by the Jira row, not by the lock |

`loadRepositoriesPage()` returns two more fields: `linkedIssues: { ready: boolean; on: string[] }` where `on`
is `owner/name` in lower case. `ready` is `getJiraCredentials()` present (no network call on this page; the
connection check stays on the Connections page). The picker keeps its search, owner collapse and
"Added by name" parts unchanged.

### Server action (`src/app/setup/actions.ts`)

```ts
setLinkedIssues(input: unknown): Promise<ActionResult>
// input: { owner: string; name: string; on: boolean }   (Zod, strict; owner/name as `ownerSchema` / repo name schema)
```

- `on: true` is refused with `{ ok: false, message }` when Jira credentials are missing.
- Inserts with `on conflict do nothing` or deletes by `lower(owner), lower(name)`; revalidates `/setup/repositories`.
- Uses the existing `guarded()` wrapper (error logging without detail).

## Run panel: before the run

`getRunPanel` adds to `RunPanelData`:

```ts
linkedIssues: null | { keys: string[] | null; leftOut: number }
```

- `null` when the repository is off or `jiraReady()` is false → the panel shows nothing about linked issues.
- Otherwise `keys` from `findKeys` over the PR's files, branch, title and body (it calls `fetchPrFiles` only in
  this case; a GitHub failure there gives `keys: null`, and the panel says the keys will be looked up when the review starts,
  because the run itself will re-read). The line is a preview; the run's own search decides. No Jira call.

`LinkedIssues.tsx` renders, above the existing action row and inside the panel's existing live region:

- keys found: `Linked issues: ABC-7, AUTO-9` (keys in the code font); with `leftOut > 0`: " and {n} more not used (limit 20)".
- none found: `Linked issues: none found in this pull request.`
- PR not readable (`keys: null`): `Linked issues: will be looked up when the review starts.`
- while the run is in the issues stage, the existing `RunProgress` shows **Loading linked issues**.

## Run panel: after the run

`RunStatusView` adds `issues: null | IssuesResult` (data-model.md), read from `review_runs.linked_issues`.
Shown in the panel's result area, below the existing notices, only when `issues` is not null:

- **Linked issues loaded ({n})**: a list; each item is `KEY · type · status` as a link to
  `{jiraBaseUrl}/browse/KEY` (`target="_blank" rel="noreferrer"`), with the text "linked from KEY" for linked
  ones.
- **Open defects ({n})**: items as "AUTO-9 · Bug · Open · linked from ABC-7" (spec US3 3), shown only when n > 0.
- **Not loaded ({n})**: each failed (non-silent) key with its reason in words:
  not found / not permitted / Jira unavailable / timed out.
- **Notices**: `unauthorized` → "Jira did not accept the credentials; no issues were loaded."; `timed_out` →
  "Loading took longer than 60 seconds; the issues above arrived in time."; `zephyr_failed` → "Zephyr test steps
  could not be loaded for some issues."; `leftOutKeys` / `leftOutLinked` → "{n} keys not used (limit 20)" /
  "{n} linked issues not used (limit 50)".

No control is added (FR-023): no edit field, no per-run switch. Lists are `<ul>` with `aria-label`s; a long list
(over 10 items) is collapsed behind the existing disclosure pattern of the panel (`<details>`), open by default
only for failures.

`failureView()` gets no new reason: an issues failure never fails a run.

## Payload safety

`RunPanelData.linkedIssues` and `RunStatusView.issues` hold keys, types, statuses, reasons and counts. They
hold no description, comment, step or summary text and no credential. The Jira base URL (an origin) is the only
setting-derived string and is used only to build the browse links; it is validated as an `https://` origin when
read.
