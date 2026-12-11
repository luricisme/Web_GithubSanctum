# Recorded GitHub fixtures

Unit tests never call the real GitHub API. Every request to `https://api.github.com` is answered
from a JSON file in this folder; a request with no file fails the test with
`No recorded fixture for <METHOD> <path>. Record one (see tests/fixtures/github/README.md).`, and a
request to any other host is blocked. The replay lives in `tests/support/msw-server.ts`; the
format is checked by `tests/support/fixtures.ts`.

## Format

One file per recorded exchange, named `<method>-<path-slug>.json`, for example
`get-rate_limit.json` or `get-repos-octo-demo-pulls-42.json`:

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

Matching is by method and path. For GraphQL (`POST /graphql`) a file may also name the
`operation` (the request's `operationName`) and `variables` (a subset the request's variables must
equal), and for REST a `query` object of URL parameters that must be present; a file with more of
these wins over a more general one, and two files that answer the same request fail the whole run.
A malformed file, or one that still has an `authorization`, `cookie` or `set-cookie` header, fails
the whole run with the file name. The `x-github-sso` header is allowed because it carries only
organisation ids (replace the real ones with neutral values such as `1001` when recording).

A file may also carry `"variant": "later"`. It answers only while the fixture server (or a test) is
in the `later` variant, switched with `POST /__control {"variant":"later"}`, and then wins over the
plain file for the same request; in the plain variant it is ignored. Two files for the same request
in the same variant still fail the run. Feature 004 uses this for a second round of data (one more
comment, review and commit), so a badge can be tested without a second stack.

## PR detail fixtures (feature 004)

The files named `post-graphql-prdetail-<owner>-<repo>-<number>.json` and
`get-repos-<owner>-<repo>-<number>-pulls-files-page-<n>.json` are **generated**, not recorded:
`npx tsx tests/support/build-pr-fixtures.ts` writes them from tests/support/build-pr-fixtures.ts,
which the fixture stack also serves from memory, so the unit tests and the end-to-end tests read the
same data. Everything in them is fictional (the 002 sample set). Edit the generator, not the JSON,
and commit both. The fixture PRs are described in
specs/004-pr-detail-readonly/contracts/ci-checks.md.

The `later` variant of F2 (`lumen-works/web-app#1207`) is generated too, with the suffix `-later` in
the file name: one more commit, and a new blob sha for `src/checkout/form.tsx`, as a push would
give. The pull-request-detail tests use it to show a viewed mark cleared when its file changes.

## Record a fixture

1. Make the read-only call once with your own GitHub CLI sign-in, for example:

   ```sh
   gh api /rate_limit --include
   ```

   `--include` prints the status line and headers above the body.

2. Remove anything private before saving: tokens, authorization and cookie headers, email
   addresses, and private repository names or content. Replace them with neutral sample values.
   Keep the status, the `content-type` header and the parts of the body the test needs.
3. Save it here in the format above, named by method and path.
4. Run `npm run test:unit`. The test that needed it now passes, offline.

Never record with a write call (POST, PATCH, PUT, DELETE against a real repository). Write
fixtures are written by hand from GitHub's documented response.
