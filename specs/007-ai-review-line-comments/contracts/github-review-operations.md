# Contract: GitHub operations added by feature 007

All live in `src/server/github/operations/review.ts`, are exported from `src/server/github/index.ts`
and go through `githubFetch` like every other operation (constitution XIV). Inputs are validated with Zod
before any request; responses are parsed with Zod and a parse failure is `GithubError("unknown")`.
Nothing from GitHub's error text is kept. The token scope is `repo` (no new scope).

## Reads

| Operation | Request | Returns |
|-----------|---------|---------|
| `fetchReviewTarget(client, ref)` | GraphQL `query` (small): `pullRequest{ id state isDraft headRefName headRefOid baseRefName baseRefOid isCrossRepository headRepository{nameWithOwner} baseRepository{nameWithOwner url} author{login} } viewer{login}` | `{ kind: "open", target: PrTarget, authorLogin, viewerLogin, isDraft, nodeId } \| { kind: "ended", state }`. `cloneUrl` is the **base** repository URL (the PR head is fetched from `refs/pull/<n>/head` there, so a fork PR needs no second remote). |
| `fetchReviewThreads(client, ref)` | GraphQL `query` of `reviewThreads` only (the same `THREAD_FIELDS` as 004, exported from `pr-detail.ts`, paged to 5 pages) | `ReviewThread[]` for the "similar thread exists" mark; no timeline, no files. |
| `fetchPrFiles(client, ref)` | `GET /repos/{o}/{r}/pulls/{n}/files` (paged, same pagination and 3,000 cap as 004) | `RestFileItem[]` with `filename`, `status`, `patch?`, `previous_filename?`, `sha`. Reuses 004's `readFiles` (extracted, not copied). |
| `fetchReviewContext(client, ref, headOid, viewerLogin)` | `GET …/pulls/{n}/reviews` (≤ 5 pages of 100), then `GET /repos/{o}/{r}/compare/{commit_id}...{headOid}` | `{ lastReview: { id, commitId, submittedAt } \| null, sinceLastUsable: boolean }`. Usable when compare `status` is `ahead` or `identical`; a 404 or any other status is `false`. Only my non-pending reviews count. |
| `fetchPendingReview(client, ref, viewerLogin)` | `GET …/pulls/{n}/reviews` (state `PENDING`, `user.login = viewer`), then `GET …/reviews/{id}/comments` (paged) | `null` or `{ reviewId, body, comments: { nodeId, path, line, startLine, side, startSide, body, commitId, outdatedPosition }[] }`. Comments with no `line` (outdated) are returned with `line: null`. |
| `findSubmittedReview(client, ref, viewerLogin, since, commitId, commentCount)` | `GET …/pulls/{n}/reviews` then `GET …/reviews/{id}/comments` for candidates | `{ id, url } \| null`; matches R8 of `research.md`. |
| `fetchPrStates(client, nodeIds)` | GraphQL `query { nodes(ids: $ids) { ... on PullRequest { id state } } }`, ≤ 50 ids per call | `Record<nodeId, "open" \| "merged" \| "closed">` for `reconcileDrafts`. |

## Writes (the only two)

### `createReview(client, ref, input)`

`POST /repos/{owner}/{repo}/pulls/{number}/reviews`, one request.

```ts
type CreateReviewInput = {
  commitId: string;                       // 40 hex: the head the comments were validated against
  event: "COMMENT" | "APPROVE" | "REQUEST_CHANGES";
  body: string;                           // summary; "" allowed for APPROVE/COMMENT with comments
  comments: {
    path: string; body: string;           // body = text + optional ```suggestion block
    line: number; side: "LEFT" | "RIGHT";
    startLine?: number; startSide?: "LEFT" | "RIGHT";   // only for a range; startSide = side
  }[];
};
type CreateReviewResult = { id: number; url: string };   // url must start with https://github.com/
```

Rules enforced **before** the request: `commitId` is a 40-hex string; every comment passed `isAnchored`
against the files fetched seconds earlier; `body` lengths within `research.md` R18; `REQUEST_CHANGES` has a
non-empty `body` or at least one comment; `APPROVE` may have none; an empty `comments` with
`COMMENT` and an empty `body` is refused (`invalid_input`). The comment text is exactly the previewed
text (nothing appended). The function sends no retry; on a thrown error it classifies:

| Situation | Code |
|-----------|------|
| 401 | `token_rejected` |
| 403 with SSO header | `sso_required` |
| 403/429 with rate-limit headers | `rate_limited` (+ `retryAt`) |
| other 403 | `access_denied` |
| 404 | `pr_not_found` |
| 422 (position, commit or review rules) | `review_rejected` |
| 5xx with a response | `github_unavailable` (definite: GitHub answered) |
| timeout, reset, DNS, TLS after the request started | `outcome_unknown` |

`outcome_unknown` is new in the **write** classifier only: reads keep mapping those to `network`.

### `deletePendingReview(client, ref, reviewId)`

`DELETE /repos/{owner}/{repo}/pulls/{number}/reviews/{review_id}`. Used only inside a confirmed submit and
only for a review that `fetchPendingReview` returned seconds before. Same classifier. A 404 is success
(it is already gone).

## Order inside a confirmed submit (`src/server/review/submit.ts`)

1. Re-read `fetchReviewTarget` + `fetchPrFiles` (+ `fetchPendingReview` for a `review` draft). If the head
   differs from the one the user confirmed → return `head_moved` with a fresh preview; nothing sent.
2. Validate every active comment (`isAnchored`, limits). Any failure → `blocked`, nothing sent.
3. Mark `submit_state = sending`.
4. If a pending review exists: `deletePendingReview`; write `pending_review_deleted` to the activity log.
5. `createReview`. Success → one transaction: draft `submitted`, outcomes, `review_submitted` entry.
   Definite failure → `submit_state = idle`, draft untouched. `outcome_unknown` → stay `unknown`.

## Contract tests (`tests/contract/github/`)

Recorded, hand-written fixtures (no real names, XV) under `tests/fixtures/github/`:
`get-pulls-reviews-*.json`, `get-pulls-review-comments-*.json`, `get-compare-*.json`,
`post-pulls-reviews-created.json`, `post-pulls-reviews-422.json`, `post-graphql-reviewtarget-*.json`, `post-graphql-reviewthreads.json`,
`post-graphql-prstates.json`.

1. `createReview` sends exactly one request, `POST …/reviews`, with the previewed comments, event, body and
   `commit_id`; a range sends `start_line` and `start_side`; a suggestion block is in `body` only.
2. A 422 → `review_rejected`; 403 + rate-limit headers → `rate_limited` with `retryAt`; a socket reset →
   `outcome_unknown`; none of them carry GitHub's text.
3. `deletePendingReview` sends only a `DELETE` to a path of the form above; 404 is success.
4. Every *read* operation sends only `GET` or a GraphQL `query` (the existing guard, extended).
5. `fetchReviewContext` ignores pending reviews and other people's reviews; compare `diverged` → not usable.
6. `githubFetch` still rejects an absolute URL (existing test, unchanged).
7. `tests/unit/github/exports.test.ts` lists the new names and nothing else.
8. `tests/contract/github/read-only.test.ts` splits in two: `fetchPrDetail` stays read-only; a new
   `review-writes.test.ts` allows exactly `POST …/reviews` and `DELETE …/reviews/{id}`.

The e2e fixture server (`tests/support/github-fixture-server.ts`) learns the same two write routes,
records them in its log with `blocked: false`, and still answers 405 to any other write.
