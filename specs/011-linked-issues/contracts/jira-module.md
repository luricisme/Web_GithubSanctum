# Contract: the Jira and Zephyr module (`src/server/issues/`)

The one place in the app that talks to Jira or Zephyr (constitution XIV, 1.5.0). Server-only: imported from
`src/server/**`, server actions and route handlers; client code cannot import it (the existing
`no-restricted-imports` boundary on `@/server`). Read-only: every request is a `GET`.

## Credentials (`src/lib/env.ts`)

```ts
getJiraCredentials(env?): { baseUrl: string; email: string; apiToken: string;
                            usedNames: string[] } | { missing: string[] }
getZephyrCredentials(env?): { baseUrl: string; accessKey: string; secretKey: string } | null
```

| Variable | Used for | Notes |
|---|---|---|
| `JIRA_BASE_URL` | Jira site | `https://<site>`; no path, no credentials in the URL. `http://127.0.0.1:<port>` only while `SANCTUM_BACKGROUND=off` |
| `JIRA_EMAIL`, alias `EMAIL` | Basic auth user | alias read only when `JIRA_EMAIL` is absent |
| `JIRA_API_TOKEN`, alias `API_TOKEN` | Basic auth password | alias read only when `JIRA_API_TOKEN` is absent |
| `ZEPHYR_ACCESS_KEY`, `ZEPHYR_SECRET_KEY` | Zephyr JWT | both or neither |
| `ZEPHYR_BASE_URL` | Zephyr site | same URL rule |

Values are trimmed; empty is missing. `{ missing }` lists variable **names** only. Every one of these names, and
both aliases, is in the child-process scrub list of `src/server/exec.ts`. No value is logged, returned to a
browser, stored, or put in an error message.

## Public surface (`index.ts`)

```ts
export type JiraStatus =
  | { kind: "not_configured"; missing: string[] }
  | { kind: "connected"; displayName: string; zephyr: "ready" | "not_configured" }
  | { kind: "rejected" }            // 401, or 403 on /myself
  | { kind: "unreachable" };        // network, timeout, 5xx

export function checkJira(deps?): Promise<JiraStatus>;            // GET /rest/api/2/myself, 10 s

export type FetchLinkedIssuesInput = {
  found: FoundKey[];                // already capped to 20 by findKeys
  signal?: AbortSignal;             // run cancel
  budgetMs?: number;                // default 60_000 (tests shorten it)
  concurrency?: number;             // default 4
  linkedCap?: number;               // default 50
};
export function fetchLinkedIssues(
  input: FetchLinkedIssuesInput,
  deps?: { fetch?: typeof fetch; now?: () => Date },
): Promise<Omit<IssueSnapshot, "version" | "loadedAt" | "found" | "jiraBaseUrl" | "leftOutKeys">>;
```

Nothing else is exported; `tests/unit/issues/exports.test.ts` keeps it that way (as `tests/unit/github/exports.test.ts`
does for GitHub). `fetchLinkedIssues` never throws because of Jira: it returns failures and notices. It throws
only for a programming error (a key that does not match the pattern, which `findKeys` already prevents).

## Transport (`client.ts`)

- `jiraFetch(path, init, deps)`: `path` must start with `/` and not `//`; the base URL is added here only.
- Headers: `Authorization: Basic base64(email:apiToken)`, `Accept: application/json`, `User-Agent: GithubSanctum`.
- Timeouts: the caller's `AbortSignal`; `checkJira` adds its own 10 s signal. No retry.
- Status mapping (closed): 401 → `unauthorized`; 403 → `forbidden`; 404 → `not_found`; 429 and 5xx and network
  errors → `unavailable`; abort → `timed_out` (stage budget) or `cancelled` (run cancel; nothing recorded).
- Every response body is read as text and parsed with Zod (`schemas.ts`); a body that fails the schema is
  `unavailable` for that issue, never a crash. Unknown fields are ignored; required fields are `key`,
  `fields.summary`, `fields.status.name`, `fields.issuetype.name`.

## Operations (`jira.ts`, `zephyr.ts`)

| Operation | Request | Used for |
|---|---|---|
| `getMyself` | `GET /rest/api/2/myself` | Setup row; Zephyr `sub` (accountId) |
| `getIssue(key)` | `GET /rest/api/2/issue/{key}?fields=summary,description,status,issuetype,resolution,labels,comment,issuelinks` | each found key |
| `searchLinked(keys)` | `GET /rest/api/3/search/jql?jql=key in (K1,K2,…)&fields=summary,status,issuetype,resolution,description,comment` | all linked issues in one call (≤ 50 keys) |
| `getTestSteps(issue)` | Zephyr Squad: signed `GET` of the teststep endpoint (2.0, paged; 1.0 on 404) | Test issues, only with Zephyr values |

`{key}` is interpolated only after matching `^[A-Z][A-Z0-9]{1,19}-\d{1,7}$`. The JQL list is built only from keys
that match the same pattern. Zephyr: JWT claims `sub`, `iss`, `qsh`, `iat`, `exp` (≈ 3 min), HS256 with the secret
key via `node:crypto`; the exact paths and headers come from the user's `fetch-testcase.mjs` (research R3) and
are pinned by a fixed-vector unit test before any contract test is written.

`plain(text | adf)` (`plain.ts`): wiki markup → plain text (headings, lists, `{code}`, links, mentions,
tables flattened, colour and macro tags dropped); ADF → text by walking `text`, `hardBreak`, `paragraph`,
`bulletList`/`orderedList`, `codeBlock`, `mention` (display name), `inlineCard` (URL). Control characters are
removed; length is cut by the caller.

## Orchestration (`load.ts`)

See research R4. In order: one `AbortController` for 60 s; pool of 4; each found key → `getIssue`; for a `Test`
issue with Zephyr values → `getTestSteps` (failure there is a notice `zephyr_failed`, not an issue failure);
then `searchLinked` over the keys in `issuelinks` of all loaded issues, minus keys already loaded, capped at 50
(`leftOutLinked` counts the rest); 401 stops new requests and adds one `unauthorized` notice; the abort turns
every unfinished key into `timed_out`; a found key that answers 404 is recorded with `silent: true`.

## Fixtures and tests

Hand-written, invented keys only (`ABC-7`, `AUTO-9`, `DEF-12`), in `tests/fixtures/issues/`:

| Fixture | Proves |
|---|---|
| `issue-with-comments-and-links` | one call returns the issue, 3 comments (one with ADF-free wiki text) and 2 links |
| `issue-test-type` + `zephyr-steps-page-1/2` | a Test issue gets its steps across two pages |
| `issue-404`, `issue-403` | per-issue failure, the others unaffected |
| `all-401` | stop after the first 401, one notice, no further requests |
| `search-linked-three` | one JQL call returns the three linked issues, ADF bodies reduced to text |
| `slow` | the 60 s budget, with `budgetMs` shortened in the test, ends in `timed_out` for the slow keys only |

The contract tests run the real module against a loopback HTTP server (the way
`tests/support/github-fixture-server.ts` serves GitHub), and also assert that every request was a `GET`, carried
no credential in the URL, and that the log of the test contains no credential value (the secrets scan of
`tests/ai/secrets-scan.test.ts` is extended to the new variable names). End-to-end tests never reach this module's
network code: the fixture stack replaces `fetchIssues` and `checkJira` (see `run-and-prompt.md`).
