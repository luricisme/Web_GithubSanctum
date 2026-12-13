# Data Model: Copilot CLI Spike

No database table, no migration (see [plan.md](./plan.md), Storage). The state below lives in the
file system and in git; the shapes are TypeScript types in `src/lib/ai/` and `src/server/ai/`,
validated with Zod where they cross a boundary. Reason ids come from
[contracts/failure-taxonomy.md](./contracts/failure-taxonomy.md).

## PrTarget (input to every operation)

What an operation needs to know about one PR. Built by the caller from data 004 already reads (or
from a fixture); the spike never calls GitHub.

| Field | Meaning | Rule |
|-------|---------|------|
| `owner`, `repo`, `number` | The PR (004's `PrRef`) | `number` > 0; owner/repo match `[A-Za-z0-9._-]+` |
| `headOid` | Head commit the AI must look at | 40 hex characters |
| `baseOid` | Base commit, for the local diff | 40 hex characters |
| `headRefName` | Head branch name | Data, never an option; checked again before a push |
| `baseRefName` | Base branch name | A push to it is refused |
| `headRepo`, `baseRepo` | `owner/name` of each side | Different values = fork (refused for push, D6) |
| `cloneUrl` | Remote to clone and to match clones against | Any string `normaliseRemoteUrl` accepts (research F1): a GitHub URL in the app; a local path, `file://` or `http://127.0.0.1:<port>/…` in tests. Compared by the normalised key, never as typed |

## Clone (found, not stored)

A directory under the repos folder whose raw `origin` URL (read from its git config) normalises to the same key as `PrTarget.cloneUrl`.
`repo-lookup` returns one of `found(path)`, `missing`, `ambiguous(paths)`; `ambiguous` and any
folder name starting with `.sanctum-` are never used. Created (when missing) as
`<repos folder>/<repo>` (suffix `-2`, `-3` on a name clash with a different repository).

## Worktree

| Field | Meaning |
|-------|---------|
| `path` | `<repos folder>/.sanctum-worktrees/<repo>-<number>-<h6>` |
| `clonePath` | The clone it was made from (its `.git/worktrees` registers it) |
| `target` | The `PrTarget` it was prepared for |
| `headOid` | Commit it is at when `ensure` returns |
| `outcome` | `created`, `reused`, `moved` (head changed, was clean), reported on every `ensure` |
| `state` | See below |

**States.** `absent` → (`ensure`) → `ready`. `ready` → (run starts) → `in_use` → (run ends) →
`ready` or `dirty`. `ready` with a changed `headOid` → (`ensure`) → `moved` then `ready`.
`dirty` (uncommitted changes, from an AI fix run or by hand) with a changed head: `ensure` fails
with `worktree_dirty` and changes nothing; `discard` is the only way forward (clarification).
`ready`/`dirty` → (`discard`) → `absent`. A folder or registration with no counterpart is a
**leftover** reported by `listLeftovers()` and removable with `discard`.

**Lock file.** `<worktree path>.lock` (beside the folder, so removing the folder keeps the lock
semantics): `{ pid, startedAt, kind }`, created with exclusive create; stale when the pid is gone.

**Private ref.** `refs/sanctum/pr/<number>` in the clone, the fetch target for the PR head. Never a
branch, never pushed.

## AiRun (in memory plus the returned result)

| Field | Meaning |
|-------|---------|
| `kind` | `review` or `fix` (selects allowlist, limits, schema) |
| `model` | The model the caller chose (required input of a run); the result also records the model the CLI reports in `session.start` |
| `limits` | `{ timeoutMs, idleMs, maxOutputBytes }`, clamped to the maximums in `limits.ts` |
| `status` | `running`, then one of `succeeded`, `failed`, `cancelled`, `timed_out` |
| `cancel()` | Stops the run and its process tree; idempotent |

## AiRunResult (always returned, never thrown for an expected failure)

```text
{ ok: true,  output: ReviewOutput | FixOutput, meta }
{ ok: false, failure: AiFailure, meta }
meta = { kind, headOid, model, cliVersion, cliPath, startedAt, durationMs,
         filesChanged: string[], denied: DeniedTool[], worktreePath }
AiFailure = { reason, message, changed: "nothing" | "worktree" | "left_behind", detail? }
DeniedTool = { tool, argument?, at }        // permission requests the CLI denied (not a failure by itself)
```

`headOid` on every result is how 007/008 notice a stale diff. `detail` is redacted, bounded text for
logs and never contains a token. `changed` is the "nothing was changed" statement the spec requires.

## ModelInfo (from the model list)

`{ id, name, description, usage, enabled, isDefault }`: `id` is what `--model` takes (`claude-sonnet-5.5`), `usage` the cost
class Copilot shows (`1x`, `15x`, `0.33x`), `enabled` false when Copilot marks it not enabled, `isDefault` the session's current
model. One entry per id, in Copilot's order; an id that could not be given to `--model` is dropped. The list includes models
of a custom provider (BYOK) next to the GitHub-hosted ones.

## Run output (validated)

Defined in [contracts/run-output-schema.md](./contracts/run-output-schema.md): `ReviewOutput`
(`findings[]`, `summary?`) and `FixOutput` (`proposals[]`, each a diff plus explanation, or
`noChangeNeeded` plus a drafted reply). Validation rejects the whole answer, never part of it.

## PushAttempt (result of one push)

| Field | Meaning |
|-------|---------|
| `outcome` | `pushed`, or a failure reason (`push_branch_moved`, `push_credentials`, `push_rejected`, `push_refused`, `fork_unsupported`) |
| `pushedOid` | Commit the remote branch now has (only on `pushed`) |
| `branch`, `repo` | What it targeted, echoed back so the preview and the audit entry match |

## Audit fields (for 009; the spike stores nothing)

Every write the spike performs can be described as: `what` (`worktree_create`, `worktree_discard`,
`clone`, `push`), `where` (`owner/repo`, PR number, path or branch), `when` (ISO time), `source`
(run id or proof name), `headOid`/`pushedOid`, and `result` (outcome or reason). The decision record
fixes these names.

## Limits and allowlists (constants in `limits.ts`, final values in the decision record)

| Constant | Initial value |
|----------|---------------|
| Default run time / maximum | 10 min / 20 min |
| Idle (no output) limit | 120 s |
| Output cap | 8 MiB |
| Version / model-list / git quick calls | 30 s |
| Clone / fetch | 10 min, with progress |
| Push | 2 min |
