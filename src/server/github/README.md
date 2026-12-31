# GitHub integration module

`src/server/github/` is the only place in the app that talks to GitHub (constitution XIV).
Everything else, including future REST and GraphQL operations and Octokit, goes through
`githubFetch`.

- **Surface**: `githubFetch(path, init?, options?)`, `GITHUB_API_BASE_URL`, the client factories
  (`createGithubClient`, `getConfiguredClient`, `hasGithubToken`) and the read-only operations
  `getViewer`, `listAccessibleRepositories`, `fetchInboxPullRequests` (feature 003) and
  `fetchPrDetail` (feature 004), `fetchPrFiles`, `fetchReviewTarget` and `fetchReviewThreads` (feature 007, the reads of the
  review flow), with `GithubError`. Nothing else is exported;
  `tests/unit/github/exports.test.ts` keeps it that way until a feature adds operations through its
  own spec.
- **Reads, and five writes**: every GraphQL document is a `query` and every REST call a `GET`, except the
  three writes of feature 009 in `operations/thread-writes.ts` (thread reply, thread resolve, PR comment; each
  only after its confirm step) and the two writes of feature 007, which exist only so a reviewer can post a review: `createReview`
  (`POST /repos/{o}/{r}/pulls/{n}/reviews`, one request with all the comments) and `deletePendingReview`
  (`DELETE .../reviews/{id}`, my own pending review, only inside a confirmed submit). Both are called
  only by `src/server/review/submit.ts` after the Submit confirm step (constitution XI).
  `tests/contract/github/read-only.test.ts` proves the PR detail stays read-only;
  `tests/contract/github/review-writes.test.ts` proves nothing else writes.
- **Paths only**: `path` must start with `/`. Absolute URLs are rejected, so no caller can reach
  another host through this module.
- **The token** is read server-side only, by `getConfiguredClient`, and never logged or returned
  (constitution XIII).
- **Server-only**: import it from `src/server/**` or a route handler (`route.ts`). ESLint blocks
  imports from pages and components under `src/app/`.
- **Tests**: unit tests replay recorded fixtures (`tests/fixtures/github/`). When a later feature
  calls GitHub from server code during end-to-end tests, it must set `options.baseUrl` to a
  local fixture server; end-to-end tests never reach the real API.
