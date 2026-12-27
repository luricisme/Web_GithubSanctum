# Contract: GitHub writes of the resolve flow

Module: `src/server/github/operations/thread-writes.ts`, exported from `src/server/github/index.ts`. It is a new
file so `tests/contract/github/read-only.test.ts` (which reads `pr-detail.ts`) keeps holding. Auth is the
existing classic token with scope `repo` (no new scope).

## Operations

```ts
replyToThread(client, input: { threadId: string; body: string }, now?): Promise<{ commentId: string; url: string }>
resolveThread(client, input: { threadId: string }, now?): Promise<{ isResolved: true }>
addPrComment(client, input: { prNodeId: string; body: string }, now?): Promise<{ commentId: string; url: string }>
```

GraphQL (variables only, never string interpolation):

| Operation | Mutation | Response checked |
|---|---|---|
| replyToThread | `addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId, body}){ comment{ id url } }` | `comment.id` non-empty string |
| resolveThread | `resolveReviewThread(input:{threadId}){ thread{ id isResolved } }` | `thread.isResolved === true` |
| addPrComment | `addComment(input:{subjectId, body}){ commentEdge{ node{ id url } } }` | `commentEdge.node.id` |

- Input is Zod-validated before sending: ids are non-empty strings of the node-id alphabet, `body` is non-empty,
  trimmed, at most 65,536 characters.
- Errors: `try { await client.graphql(...) } catch (e) { throw toWriteError(e, now()) }`. A response that is not
  parseable after the request was sent is `outcome_unknown`, never a success.
- One request per operation; no retry inside the module.

## Reply ledger and settling (`src/server/resolve/replies.ts`)

1. Before a call the row goes `draft` → `sending` with `sending_at = now()` (one transaction), so two sends can
   never run for the same row.
2. On success: `sent`, `github_comment_id`, `sent_at`; the activity entry (`thread_reply` or `pr_comment`) is
   written in the same transaction.
3. On `outcome_unknown`, or for a row found `sending` at start-up: **settle** by reading the thread (or the
   PR's conversation) with `fetchPrDetail` and looking for a comment by the viewer whose body equals the
   confirmed body and which was created at or after `sending_at` minus 2 minutes. Found → `sent`. Not found and
   GitHub reachable → back to `draft` with the error `outcome_unknown` shown; the user may send again.
   Not reachable → stays `sending` and the dialog says it is not known.
4. A known failure (`access_denied`, `pr_not_found`, `rate_limited` with `retryAt`, `review_rejected`) → `failed`
   with the code; a retry sets `draft` again by user action.
5. Resolve is sent only when the reply is `sent` (or the row has no reply to send), and only when the thread is
   still unresolved after a fresh read; already resolved → `resolve_state = skipped` with a note.
6. A thread that GitHub says is gone or already resolved by someone else is `skipped` with the reason shown.

## Fixtures

`tests/fixtures/github/post-graphql-thread-reply.json`, `…-resolve-thread.json`, `…-add-comment.json` (success),
and variants for a 403 (`access_denied`), a rate limit with `retry-after`, a 200 with `errors`, and an empty body.
Hand-written (no real names: repository `example-org/sample-repo`, users `reviewer-a`, `author-b`). Contract test
`tests/contract/github/thread-writes.test.ts` records method, path, query name and variables with a spy `fetch`
as `review-writes.test.ts` does. The e2e fixture server (`tests/support/github-fixture-server.ts`) gains the
three mutations, modes `reply_403`, `reply_drop`, and a request log at `/__requests`.
