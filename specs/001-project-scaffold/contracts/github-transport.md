# Contract: GitHub Transport and Fixtures

Module: `src/server/github/`. It is the only place any GitHub access will go (constitution XIV). In
this feature it has **no GitHub operations**: no login, no PR data, no write.

## Module surface

| Export | Purpose |
|--------|---------|
| `githubFetch(path, init?, options?)` | send a request to the GitHub API base URL with the standard headers, using `options.fetch` or the global `fetch` |
| `GITHUB_API_BASE_URL` | default `https://api.github.com`, overridable for tests |

Rules:

- `path` is a path under the base URL, never an absolute URL; an absolute URL is rejected, so no
  caller can send a request to another host through the module.
- The module never reads or logs a token. Authentication is added by the first feature that needs
  it, server-side only (constitution XIII).
- The module is imported only from server code under `src/server/` and route handlers. A lint rule
  forbids importing it from client components.
- A test asserts the module's exports are exactly the two above, which is how "no operations" is
  verified (spec Story 3, scenario 4).

## Fixture format

One JSON file per recorded exchange in `tests/fixtures/github/`, named `<method>-<path-slug>.json`.

```json
{
  "request": { "method": "GET", "path": "/rate_limit" },
  "response": {
    "status": 200,
    "headers": { "content-type": "application/json; charset=utf-8" },
    "body": {}
  },
  "recordedAt": "2026-12-10",
  "note": "what this fixture is for"
}
```

Rules:

- Tokens, authorization headers, emails and private repository data are removed before saving.
- The loader validates each file with a Zod schema and fails the run on a malformed fixture.
- Matching is by method and path. A request with no matching fixture fails the test with
  `No recorded fixture for <METHOD> <path>. Record one (see tests/fixtures/github/README.md).`
- Requests to any host other than the configured base URL fail the test (offline guard).
- The seed fixture is a minimal sample, enough to prove the pattern; real fixtures arrive with the
  features that use them.

## How to record a fixture (documented in the fixtures README, FR-011)

1. Make the read-only call once with your own credentials, for example `gh api /rate_limit`.
2. Remove anything private; keep status, content-type and the body.
3. Save it in the format above, named by method and path.
4. Run `npm run test:unit`; the contract test that needs it should now pass offline.

A recorder script is deferred to the first feature that calls GitHub, because recording needs a
credential and this feature uses none.
