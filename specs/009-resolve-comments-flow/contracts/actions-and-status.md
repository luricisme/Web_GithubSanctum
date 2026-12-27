# Contract: server actions, status route and UI of the resolve flow

All actions are in `src/app/pr/resolve-actions.ts` (`"use server"`, async functions only). Zod schemas and types
live in `src/lib/resolve/schema.ts`. Every action returns `ResolveActionResult` =
`{ ok: true, ... } | { ok: false, code, message, retryAt? }` (same shape idea as `ReviewActionResult`), built by
the same `failure()`/`fromGithub()` helpers, and re-reads the PR live before it trusts stored state.

## Actions

| Action | Input | Does |
|---|---|---|
| `getResolvePanel` | `{owner, repo, number}` | preflight (models, repos folder, Copilot) for flow `resolve`, defaults (model, also-resolve), fork flag, worktree state (none, clean, has changes), live proposals, push and reply state, quick-check configured or not |
| `startResolveRun` | `{owner, repo, number, targets: string[] (≤20 refs), model, ruleSetIds, instruction?}` | checks (fork, not mine, clean worktree, no run) then `startResolveJob`; returns `{runId}` |
| `cancelResolveRun` | `{runId}` | `cancelActiveRun` |
| `regenerateProposal` | `{proposalId, instruction?}` | one-target run, supersedes the old row |
| `setProposalState` | `{proposalId, to: 'approved'\|'rejected'\|'proposed'}` | state machine (`src/lib/resolve/state.ts`) |
| `editProposalDiff` | `{proposalId, diff}` | validates with `git apply --check` against the clean head, stores, marks edited |
| `applyApproved` | `{owner, repo, number}` | apply step; returns per-proposal result and the combined diff |
| `backToProposals` | `{owner, repo, number}` | reverse applied proposals |
| `getCombinedDiff` | `{owner, repo, number}` | files with source ai/hand, fingerprint |
| `runQuickCheck` | `{owner, repo, number}` | runs once, returns the result |
| `prepareCommit` | `{owner, repo, number}` | drafted message, branch, files, combined diff, stale check |
| `commitAndPush` | `{owner, repo, number, message}` | one commit and push; returns commit and link, or the failure |
| `prepareReplies` | `{owner, repo, number, pushId?}` | creates or loads the reply drafts |
| `saveReplyDraft` | `{replyId, body?, alsoResolve?, skip?}` | local edit |
| `sendReplies` | `{owner, repo, number, replyIds: number[]}` | sends exactly those rows (ledger rules) |
| `openInVsCode` | `{owner, repo, number}` | prepares the worktree if needed, starts the editor |
| `discardResolveWorktree` | `{owner, repo, number, confirmLoss: boolean}` | refuses when changes exist unless `confirmLoss` |
| `markFindingsFixed` | internal, called by `commitAndPush` | sets finding outcome `fixed` |

## Status route

`GET /api/resolve/runs/[id]` (`connection()`, `no-store`) returns `ResolveRunStatus`:
`{id, status, stage, keptCount, failedCount, failed: [{ref, reason}], failure|null, noRules}`. The panel polls
every 1500 ms like `AiRunPanel` and refreshes proposals when the status leaves `running`.

## Preconditions the actions enforce

- `startResolveRun`: PR open, I am the author, head repository equals base repository (`checkPushTarget`),
  `targets.length` between 1 and 20, every ref still exists and is not resolved or done, worktree clean, no run
  `running` for the PR, preflight ok.
- `applyApproved`, `prepareCommit`, `commitAndPush`: the live head equals the proposals' `head_oid`
  (`stale_head` otherwise); no run in progress.
- `commitAndPush`: at least one applied proposal or a hand change; message non-empty (≤ 2,000 characters).
- `sendReplies`: only ids that belong to this PR and are `draft` or `failed`; the confirm text sent equals the
  stored text.

## UI contract

- `ResolveProvider` (client) holds `selected: Set<ref>`, proposals by ref and the step
  (`proposals` → `apply` → `pushed` → `replies`). It receives server data as props, calls actions, and calls
  `router.refresh()` after state changes, as `DraftProvider` does.
- `ProposalBox` is `article[data-comment-id="proposal-<id>"][data-proposal-state]` with buttons
  `data-action="approve" | "delete" (Reject) | "restore" (undo) | "edit"` plus **Regenerate**. The proposal is
  visibly distinct from GitHub text (sky AI tint, "AI proposal" label) and from my text.
- `ResolveDock` has `role="region"` with an accessible name; step changes and results are announced through the
  existing live region helper used by the run panel.
- Keyboard: `a` approve (added to `SHORTCUTS`), existing `j k e d u ?`; the help dialog lists `a`.
