# Jira and Zephyr module

`src/server/issues/` is the only place in the app that talks to Jira or Zephyr (constitution XIV,
1.5.0). It exists for feature 011, Linked issues (`specs/011-linked-issues/`).

- **Surface**: `checkJira` (the Setup row) and `fetchLinkedIssues` (the issues stage of a review run). Nothing
  else is exported; `tests/unit/issues/exports.test.ts` keeps it that way until a feature adds operations
  through its own spec.
- **Read-only**: every request is a `GET`. `tests/contract/issues/` asserts it against a local fixture server.
- **Paths only**: `jiraGetJson(path, schema, …)` takes a path that starts with one `/`; the base URL comes
  from `JIRA_BASE_URL` in the gitignored `.env` (an `https://` origin, or a loopback `http` URL for the
  fixture stack only).
- **Credentials**: read by `getJiraCredentials()` / `getZephyrCredentials()` in `src/lib/env.ts`; used here
  to build the Basic header and the Zephyr JWT and nowhere else. They are never logged, stored, returned to
  the browser or inherited by a child process (`TOKEN_VARIABLES` in `src/lib/desktop/scrubbed-names.ts`).
- **Server-only**: import it from `src/server/**`, server actions, route handlers or a server page.
  ESLint blocks imports from components and `src/lib`.
- **Failures**: a Jira problem is a `JiraError` code (`unauthorized`, `forbidden`, `not_found`, `unavailable`,
  `timed_out`, `cancelled`, `not_configured`), never a message from Jira. `fetchLinkedIssues` turns them into
  per-issue failures and never throws because of Jira.
- **Tests**: contract tests run the real module against `tests/support/jira-fixture-server.ts`, which serves
  the hand-written files of `tests/fixtures/issues/` (invented keys only). End-to-end tests never reach this
  module's network code: the fixture stack answers from `src/server/issues/canned.ts`.
