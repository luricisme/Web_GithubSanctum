# Jira and Zephyr fixtures

Hand-written responses for the contract tests of `src/server/issues/` (feature 011). One JSON file per
request, named `<method>-<path-with-dashes>[-<variant>].json`, in the same shape as `tests/fixtures/github/`
minus the recording fields: `{ "request": { "method", "path", "query"? }, "response": { "status", "body" } }`.

- Invented keys only (`ABC-7`, `AUTO-9`, `DEF-12`, `GHO-1`); no real site, e-mail, account or token.
- Served by `tests/support/jira-fixture-server.ts`; end-to-end tests never reach a Jira server.
