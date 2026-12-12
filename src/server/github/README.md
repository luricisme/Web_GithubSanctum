# GitHub integration module

`src/server/github/` is the only place in the app that talks to GitHub (constitution XIV).
Everything else, including future REST and GraphQL operations and Octokit, goes through
`githubFetch`.

- **Surface**: `githubFetch(path, init?, options?)`, `GITHUB_API_BASE_URL`, the client factories
  (`createGithubClient`, `getConfiguredClient`, `hasGithubToken`) and the read-only operations
  `getViewer`, `listAccessibleRepositories`, `fetchInboxPullRequests` (feature 003) and
  `fetchPrDetail` (feature 004), with `GithubError`. Nothing else is exported;
  `tests/unit/github/exports.test.ts` keeps it that way until a feature adds operations through its
  own spec.
- **Read-only**: every GraphQL document is a `query` and every REST call a `GET`; nothing in this
  module writes to GitHub (`tests/contract/github/read-only.test.ts`).
- **Paths only**: `path` must start with `/`. Absolute URLs are rejected, so no caller can reach
  another host through this module.
- **The token** is read server-side only, by `getConfiguredClient`, and never logged or returned
  (constitution XIII).
- **Server-only**: import it from `src/server/**` or a route handler (`route.ts`). ESLint blocks
  imports from pages and components under `src/app/`.
- **Tests**: unit tests replay recorded fixtures (`tests/fixtures/github/`). When a later feature
  calls GitHub from server code during end-to-end tests, it must set `options.baseUrl` to a
  local fixture server; end-to-end tests never reach the real API.
