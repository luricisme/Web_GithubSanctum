# GitHub integration module

`src/server/github/` is the only place in the app that talks to GitHub (constitution XIV).
Everything else, including future REST and GraphQL operations and Octokit, goes through
`githubFetch`.

- **Surface**: `githubFetch(path, init?, options?)` and `GITHUB_API_BASE_URL`. Nothing else is
  exported; `tests/unit/github/exports.test.ts` keeps it that way until a feature adds operations
  through its own spec.
- **Paths only**: `path` must start with `/`. Absolute URLs are rejected, so no caller can reach
  another host through this module.
- **No token here yet**: the module never reads or logs a credential. The first feature that
  needs authentication adds it server-side (constitution XIII).
- **Server-only**: import it from `src/server/**` or a route handler (`route.ts`). ESLint blocks
  imports from pages and components under `src/app/`.
- **Tests**: unit tests replay recorded fixtures (`tests/fixtures/github/`). When a later feature
  calls GitHub from server code during end-to-end tests, it must set `options.baseUrl` to a
  local fixture server; end-to-end tests never reach the real API.
