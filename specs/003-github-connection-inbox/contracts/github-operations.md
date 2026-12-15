# Contract: GitHub operations

Module: `src/server/github/`. It stays the only place the app talks to GitHub (Constitution XIV).
Feature 001 gave it a transport with no operations and no token; this feature adds the operations
the inbox needs. All of them are **read-only**.

## Module surface

`src/server/github/index.ts` exports exactly these names; `tests/unit/github/exports.test.ts` is
updated to this list (it was written to fail until a feature adds operations through its own spec,
and this is that spec).

| Export | Kind | Purpose |
|--------|------|---------|
| `githubFetch`, `GITHUB_API_BASE_URL` | function, const | Unchanged transport from 001. |
| `createGithubClient(options)` | function | Octokit over `githubFetch`; `options`: `{ token, baseUrl?, fetch? }`. |
| `getConfiguredClient()` | function | Reads the token and the loopback-only base URL override and returns a client, or `null` when there is no token. The only way the fetch pipeline gets a client. |
| `hasGithubToken()` | function | True when a token is set; never exposes it. |
| `getViewer(client)` | operation | `GET /user` → `{ login, scopes, tokenKind }`. |
| `listAccessibleRepositories(client)` | operation | `GET /user/repos` all pages → `{ repositories, ssoOrganizations }`. |
| `fetchInboxPullRequests(client, viewerLogin)` | operation | Four searches → `{ mine, review, ssoOrganizations, capped }`. |
| `GithubError`, `GithubErrorCode` | class, type | The closed error set below. |

No other module imports Octokit or `fetch` for GitHub. `getGithubToken()` (in `src/lib/env.ts`)
is imported only by `src/server/github/client.ts` (`getConfiguredClient`); `src/server/connections/github.ts`
and `src/server/inbox/fetch-run.ts` get their client from `getConfiguredClient()`.

## Transport adapter

`createGithubClient` builds `new Octokit({ auth, baseUrl, request: { fetch } })` and exposes only `request(route, params)` and `graphql(query, variables)` (the `GithubClient` interface the operations use).
The `fetch` given to Octokit does this and nothing else:

1. Parse the absolute URL Octokit built; if its origin is not the configured base origin, throw.
2. Call `githubFetch(url.pathname + url.search, init, { baseUrl, fetch: options.fetch })`.

`baseUrl` defaults to `GITHUB_API_BASE_URL`. `GITHUB_API_BASE_URL` from the environment is accepted
only if it parses as `http://127.0.0.1:<port>` or `http://localhost:<port>`; otherwise it is ignored
(research R7). No throttling, retry or request-log plugin is installed.

## Operations

### `getViewer`

`GET /user`. Maps: 200 → `login` and the `x-oauth-scopes` header split on commas. A token that starts
with `github_pat_` or a 200 with no `x-oauth-scopes` header → `tokenKind: "fine_grained"`, otherwise
`"classic"`. `401` → `GithubError("token_rejected")`.

### `listAccessibleRepositories`

`GET /user/repos?per_page=100&affiliation=owner,collaborator,organization_member`, all pages through
the loop in the operation (`page` 1, 2, … until a page has fewer than 100 items). The Zod schema keeps only `owner.login`, `name`, `private`, `archived`; the rest of
each object is dropped. If any response carries `x-github-sso: partial-results; organizations=<ids>`,
the ids are returned in `ssoOrganizations` (ids only; no URL from the header is kept or followed).

### `fetchInboxPullRequests`

Four searches with GraphQL operation name `InboxSearch`, 50 per page, until `hasNextPage` is false or
1,000 results (then `capped: true`):

| List | Search string |
|------|---------------|
| `mine` | `is:pr is:open author:<login>` |
| `review` (requested) | `is:pr is:open review-requested:<login>` |
| `review` (assigned) | `is:pr is:open assignee:<login> -author:<login>` |
| `review` (reviewed) | `is:pr is:open reviewed-by:<login> -author:<login>` |

`<login>` is validated against the GitHub login pattern before it is placed in a search string.
Result per PR (after the Zod schema): `nodeId, owner, repo, number, title, url, authorLogin, headRef,
baseRef, isDraft, ciState, reviewState, unresolvedThreads, changedFiles, additions, deletions,
commentsCount, reviewsCount, updatedAt`, plus for the reviewed search `reviewReason`
(`reviewed_changed` only when `viewerLatestReview.commit.oid !== headOid`; otherwise the PR is
dropped, because nothing changed since my review). A PR present in both `requested` and `reviewed`
results keeps `requested`.

Mapping from GraphQL values is the table in research R5. Pure mappers live in `map.ts` and have
unit tests; they never throw on an unknown enum value (an unknown CI state maps to `none`, an unknown
review decision to `pending`).

Threads: a PR whose `reviewThreads.totalCount` is above 100 gets follow-up pages of
`reviewThreads(first: 100, after: $cursor)` (operation `PrThreads`), at most 10 per PR.

GraphQL partial errors: if the response has `data` and `errors`, the data is used and
`partial` is reported with the codes found (`sso_required` for `FORBIDDEN` on an organisation,
`unknown` otherwise). A response with `errors` and no `data` throws.

## Error set

`GithubError` carries only `code` and, for `rate_limited`, `retryAt` (a Date). No message from GitHub,
no URL, no header is kept.

| Code | When |
|------|------|
| `token_rejected` | HTTP 401 |
| `missing_scope` | `getViewer` scopes lack `repo` or `read:org` (raised by the caller of `getViewer`, not the transport) |
| `rate_limited` | HTTP 429, or 403 with `x-ratelimit-remaining: 0` or a `retry-after` header, or a GraphQL `RATE_LIMITED` error. `retryAt` from `retry-after` or `x-ratelimit-reset`; if neither, now + 15 minutes. |
| `sso_required` | HTTP 403 with an `x-github-sso: required` header |
| `github_unavailable` | HTTP 5xx |
| `network` | the request did not complete (DNS, refused, timeout, TLS) |
| `unknown` | any other status or an unexpected response shape (the Zod schema failed) |

`fine_grained_token` and `not_connected` are decided before any request (no token; token prefix) and
use the same vocabulary. Requests have a 20 s timeout (`AbortSignal.timeout`).

## Fixtures and contract tests

Recorded fixtures live in `tests/fixtures/github/`. Changes to the 001 fixture rules:

- `request.operation` (optional string) matches a GraphQL `operationName` for `POST /graphql`;
  `request.variables` (optional object) must be a subset of the request's variables (an expected
  `null` also matches an absent value, so page 1 has `after: null`); `request.query` (optional
  object of strings) must be present in the URL parameters (REST pages). Without them, matching
  stays by method and path. Two files that answer the same request fail the load, and the most
  specific matching file wins.
- The `x-github-sso` response header is now allowed (it carries organisation ids; recorded values are
  replaced by neutral ones such as `1001`). `authorization`, `cookie` and `set-cookie` stay forbidden.
- The "no fixture" message names the operation: `No recorded fixture for POST /graphql (InboxSearch)`.
- Recorded data is anonymised (fictional logins, repositories and titles; real data is never committed).

Fixture set (names are `<method>-<slug>.json`): `get-user` (classic, both scopes), `get-user-fine-grained`,
`get-user-missing-scope`, `get-user-extra-scope`, `get-user-401`, `get-user-repos-page-1/2`,
`get-user-repos-sso-partial`, `post-graphql-inboxsearch-mine`, `...-requested`, `...-reviewed`
(each with a page 2 where needed), `post-graphql-prthreads`, `post-graphql-inboxsearch-partial-errors`,
`get-rate_limit-exhausted`.

Contract tests (`tests/contract/github/*.test.ts`, run in the `unit` project) replay these through
`createGithubClient` and assert: mapped values for every CI/review/draft/changed case, all pages
fetched, the 1,000-result cap, partial errors, each error code, that exactly the expected requests were
made (all `GET` or the read-only `POST /graphql`), and that no request carries a header named other than
`authorization`, `accept`, `content-type`, `user-agent`, `x-github-api-version`. A test also asserts that
the token string never appears in any thrown error, log call or returned value (spec SC-005).

## Read-only guarantee

A test wraps the client's fetch and fails on any method other than `GET`, or `POST` to `/graphql` with
a query whose first token is `query` (never `mutation`). The same guard runs in the fixture server for
e2e (spec SC-004).
