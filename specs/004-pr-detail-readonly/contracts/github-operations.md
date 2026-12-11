# Contract: GitHub operations (additions)

Module: `src/server/github/`, still the only place the app talks to GitHub (Constitution XIV).
This feature adds **read-only** operations to the surface defined in
[Feature 003's contract](../../003-github-connection-inbox/contracts/github-operations.md); the
transport, Octokit adapter, error mapping and "query documents only, never a mutation" rule are
unchanged. `tests/unit/github/exports.test.ts` is updated to the list below.

## Module surface additions

| Export | Kind | Purpose |
|--------|------|---------|
| `fetchPrDetail(client, ref)` | operation | `ref = { owner, repo, number }` → `PrDetailResult` (below). |
| `PrDetailResult`, `RawPrDetail` | types | Result of the operation, before the loader adds `loadedAt`. |
| `GithubErrorCode` | type | Gains `pr_not_found`. |

Nothing else is exported. `ref` is validated first: `owner` against `^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$`,
`repo` against `^[A-Za-z0-9._-]{1,100}$`, `number` an integer from 1 to 2,147,483,647. A value that
fails throws `GithubError("pr_not_found")` before any request (the page maps it to `invalid_address`
earlier, so this is a second guard).

## `fetchPrDetail`

Runs the `PrDetail` GraphQL document first. A merged or closed PR ends there (no files are read for
it); an open one then reads, in parallel, the timeline pages, the thread pages and the REST files
chain, then maps and validates the union.

### Result

```text
PrDetailResult =
  | { kind: "open",   detail: RawPrDetail }
  | { kind: "ended",  state: "merged" | "closed", url: string | null }
```

An `ended` result carries no content (spec FR-004). A `null` pull request throws
`GithubError("pr_not_found")`.

### GraphQL: `PrDetail`

One request, operation name `PrDetail`, variables `owner`, `name`, `number`:

```graphql
query PrDetail($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      id number title url state merged isDraft body createdAt updatedAt
      author { login }
      baseRefName headRefName headRefOid isCrossRepository reviewDecision
      changedFiles additions deletions
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      timelineItems(first: 100, itemTypes: [ISSUE_COMMENT, PULL_REQUEST_REVIEW, PULL_REQUEST_COMMIT]) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          __typename
          ... on IssueComment { id body createdAt url author { login } }
          ... on PullRequestReview { id state body submittedAt url author { login } comments { totalCount } }
          ... on PullRequestCommit { id url commit { oid messageHeadline authoredDate author { name user { login } } committer { user { login } } } }
        }
      }
      reviewThreads(first: 100) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          id isResolved isOutdated path line startLine originalLine originalStartLine diffSide startDiffSide
          resolvedBy { login }
          comments(first: 50) {
            totalCount
            nodes { id body createdAt url diffHunk author { login } }
          }
        }
      }
    }
  }
  viewer { login }
}
```

This document was run against a public pull request on 2026-12-11 and returned no errors
(research, Probe 1). Follow-up pages, operation names `PrTimeline` and `PrReviewThreads`, take
`$id: ID!, $after: String` and select `node(id: $id) { ... on PullRequest { timelineItems(...) | reviewThreads(...) } }`
with the same field selections. Limits: at most 10 timeline pages and 5 thread pages after the
first (so 1,000 items and 500 threads in total); reaching a limit sets the matching `*Truncated`.

### REST: changed files

`GET /repos/{owner}/{repo}/pulls/{number}/files?per_page=100&page=N`, pages 1, 2, … until a page
has fewer than 100 items or page 30 is reached (3,000 files, GitHub's own limit; reaching it sets
`filesTruncated`). A Zod schema keeps only `filename`, `status`, `additions`, `deletions`, `sha`,
`previous_filename` and `patch`. Mapping:

| GitHub | `ChangedFile` |
|--------|---------------|
| `status` `added`, `removed`, `modified`, `renamed`, `copied`, `changed` | `added`, `deleted`, `modified`, `renamed`, `added`, `modified` |
| `patch` present | `diff { kind: "text", patch }` |
| no `patch`, `additions + deletions == 0`, `status` `renamed` | `none / renamed_only` |
| no `patch`, `additions + deletions == 0`, other | `none / binary_or_empty` |
| no `patch`, `additions + deletions > 0` | `none / too_large` |

GitHub omits `patch` for binary files, for empty files and for text files too large to show.
Binary and empty files both report no changed lines, so REST cannot tell them apart; the message
for `binary_or_empty` says exactly that ("Binary or empty file: no text changes to show"), which
explains both cases the spec lists (FR-012). A text file too large for GitHub reports changed
lines but no patch, which is how `too_large` is told apart. A fixture of each case (a contract
test) pins the table. **verify** with a real PR in quickstart B3.

### Mapping rules (pure, in `map.ts`; unit-tested, never throw on unknown values)

- `state`: `OPEN` → `open` (and `isDraft` as given); `MERGED` → `ended / merged`; `CLOSED` →
  `ended / closed`. An unknown state is treated as `ended / closed` (never show it as live).
- CI and review state: the same mappers as the inbox (`mapCiState`, `mapReviewState`).
- Review `state`: `APPROVED` → `approved`, `CHANGES_REQUESTED` → `changes_requested`, `COMMENTED` →
  `commented`, `DISMISSED` → `dismissed`, `PENDING` → dropped; anything else → `commented`.
- Authors: a null author is `ghost`; a commit with no linked user shows its author `name`.
- Thread `side`: `LEFT` → `left`, everything else → `right`. `line` is null when GitHub gives
  null (outdated). A thread with no `path` is dropped.
- URLs: every `url` is kept only if it starts with `https://github.com/`, otherwise null (a comment
  with no safe URL has no "open on GitHub" link). `isFork` is `isCrossRepository`.
- Every text field is a string with no length change; control characters are stripped except
  newline and tab (rendering rules are in [pr-detail-ui.md](./pr-detail-ui.md)).
- Bodies above 65,536 characters are cut at that length and flagged `bodyTruncated` (shown with
  "open on GitHub for the rest").

### Failures

`fetchPrDetail` reuses `toGithubError`. Additionally: GraphQL `NOT_FOUND` (or a null pull request)
→ `GithubError("pr_not_found")`; a response with `data` and `errors` of type `FORBIDDEN` returns what
it has and sets `partial` (SSO). `PrDetailResult` therefore also carries
`partial: ErrorCode[]`, which the page shows as the existing "partial" notice wording. A rate limit
raises `rate_limited` with `retryAt`, exactly as in 003. No request is retried.

## `InboxSearch` change (Feature 003 operation)

The existing document gains, inside the `... on PullRequest` selection:

```graphql
commits(last: 100) { nodes { commit { committedDate author { user { login } } committer { user { login } } } } }
comments(last: 100) { nodes { createdAt author { login } } }
reviews(last: 100) { nodes { submittedAt author { login } } }
```

and keeps the existing `commits(last: 1)` selection under an alias (`lastCommit: commits(last: 1)`)
so the CI mapping is unchanged. Probe 3 measured the added cost at 1 point for two PRs.
`fetchInboxPullRequests(client, viewerLogin)` already receives the viewer login; the mapper builds
`PullRequestRecord.activity`:

- `comments`: `createdAt` of issue comments whose author login is not the viewer (case-insensitive);
  a null author (ghost) counts as someone else's.
- `reviews`: `submittedAt` of reviews not by the viewer and not `PENDING` (null `submittedAt` is skipped).
- `commits`: `committedDate` of commits where neither the author's nor the committer's login is the viewer.
- Each list sorted ascending, at most the newest 100.

## Contract tests (`tests/contract/github/`)

Replayed from recorded-format fixtures (R11); each name below is one test:

1. `pr-detail`: full mapping of the three rich fixtures (every timeline kind, threads in all states,
   outdated thread with `diffHunk`, a range thread, comments over 50, null authors).
2. `pr-detail-pages`: a PR with 230 timeline items and 130 threads follows the cursors; a PR at the
   1,000-item limit sets `timelineTruncated`.
3. `pr-files`: three pages of files, each file kind in the table above, the 3,000-file limit.
4. `pr-detail-ended`: `MERGED` and `CLOSED` give `ended`; no content is read from them.
5. `pr-detail-errors`: `pr_not_found` (null pull request, `NOT_FOUND` error, invalid `ref`),
   `rate_limited` with and without `retry-after`, `token_rejected`, `github_unavailable`, `network`,
   partial SSO; the thrown error never contains a message, URL or header from GitHub.
6. `inbox-activity`: activity lists exclude my items and ghosts count as others; cap at 100;
   existing inbox fixtures still map unchanged.
7. `read-only`: no document of this feature is a `mutation` (the existing `isReadOnlyGraphql`
   check, applied to the new documents), and the REST call is a `GET`.
