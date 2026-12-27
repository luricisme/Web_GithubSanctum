# Contract: failure taxonomy

The closed set of reasons (`AiFailureReason` in `src/lib/ai/failures.ts`). Every failing result
carries one, a human message that says what to do next, and `changed`. 006-008 map reasons to UI;
none adds a reason without amending this file. Messages are plain English (the app's UI language);
the wording below is the draft the decision record freezes.

`changed`: **nothing** = no file, ref or remote was altered; **worktree** = only the PR's worktree
differs; **left_behind** = something partial remains and is named in `detail`.

| Reason | When | Message (draft) | `changed` |
|--------|------|-----------------|-----------|
| `copilot_not_installed` | no `copilot.exe` / `copilot.com` on `PATH`, or only a script wrapper (`copilot.cmd`, `copilot.ps1`) the app cannot start without a shell | Copilot CLI is not installed (or only as a script wrapper the app cannot start; install the standalone copilot.exe). Install it, then check again in Setup, Connections. | nothing |
| `copilot_not_signed_in` | no login in config, or stderr `No supported model available` with no `session.error` (the same signature appears when the plan offers no model or a custom provider has no explicit model, live proof L0) | Copilot CLI has no usable model: it is not signed in, your plan offers none, or a custom provider needs an explicit model. Run `copilot login`, or choose a model, then try again. | nothing |
| `copilot_too_old` | version below the minimum proven in the record | This Copilot CLI version (x) is older than the one this app was proven with (y). Run `copilot update`. | nothing |
| `model_unavailable` | `session.error` `Model "…" is not available`, or not in the list | Model "x" is not available to your Copilot plan. Pick another model. | nothing |
| `repos_folder_unset` | no repos folder setting | Set the repos folder in Setup, Repositories. | nothing |
| `repos_folder_unusable` | missing, not a directory, not writable (`probeFolder`), or (Windows) the worktree path would exceed 205 characters | The repos folder cannot be used: it is missing or not writable. | nothing |
| `repo_ambiguous` | two or more clones share the PR repository's URL | More than one clone of owner/repo was found in the repos folder: list. Keep one. | nothing |
| `clone_failed` | `git clone` fails (network, space, not found) | Could not clone owner/repo into the repos folder. Reason. | `left_behind` if a partial folder remains, else `nothing` |
| `fetch_failed` | `git fetch` of the pull ref fails | Could not fetch the PR from GitHub. Reason. | nothing |
| `git_credentials` | clone or fetch needs a login git does not have | Git has no saved sign-in for this repository. Run `gh auth login` or `git fetch` once in a terminal. | nothing |
| `head_missing` | the head commit is not in the fetched ref (PR force-pushed again, closed) | The PR changed while it was being prepared. Refresh the PR and try again. | nothing |
| `worktree_dirty` | head changed and the worktree has uncommitted changes, or a `review` run is asked to start on a worktree that has any (it could not undo its own changes) | The worktree for this PR has uncommitted changes, so it was left as it is. Discard it to continue. | nothing |
| `worktree_not_managed` | `discard` or `startRun` given a path that is not a registered app worktree | Refused: that folder is not a worktree this app created. | nothing |
| `worktree_locked` | files cannot be removed (in use) after retries | The worktree could not be removed because a file is in use. Close programs using it and discard again. | `left_behind` |
| `run_in_progress` | the PR already has a run (lock) | A run is already in progress for this PR. Cancel it first. | nothing |
| `timeout` | run exceeded its time or idle limit | The run took longer than N minutes and was stopped. | `worktree` if files changed, else `nothing` |
| `cancelled` | `cancel()` called | The run was cancelled. | as above |
| `output_too_large` | output cap exceeded | The AI produced more output than allowed and was stopped. | as above |
| `no_usable_output` | no assistant message, or empty | The AI finished without an answer. Try again. | as above |
| `invalid_output` | schema, extraction or anchoring check failed | The AI answer could not be used (rule). Try again. | as above |
| `review_modified_files` | a `review` run changed files | The review run changed files, which it must not do. Its changes were discarded and no findings were kept. | nothing (after discard) |
| `copilot_failed` | non-zero exit with none of the above | Copilot CLI stopped with an error: excerpt. | as above |
| `fork_unsupported` | head repository differs from base repository | Fixes cannot be pushed to a fork (not supported in v1). | nothing |
| `push_refused` | branch empty, option-like, invalid, equals the base branch, or remote is not the head repository | Refused: reason. Nothing was pushed. | nothing |
| `push_branch_moved` | remote rejected a non-fast-forward | The PR branch changed on GitHub since this worktree was made. Refresh and re-run. The app never forces a push. | nothing |
| `push_credentials` | authentication or permission failure on push | Git is not allowed to push to this branch (no saved sign-in or no write access). | nothing |
| `push_rejected` | protected branch or a hook declined | GitHub rejected the push: excerpt. | nothing |
| `commit_failed` | feature 009: no git identity, or git refused the commit | The commit could not be made: set user.name and user.email for this clone, or read the git message shown. Nothing was pushed. | nothing |
| `patch_failed` | feature 009: a proposal's diff does not apply | A proposal's change does not apply to the current files. Edit or reject it, or regenerate. | worktree |
| `stale_head` | feature 009: the PR head moved since the worktree was prepared | The pull request changed on GitHub since this was prepared. Refresh the worktree and regenerate. | nothing |
| `internal` | anything unexpected | Something went wrong inside the app: id. Nothing was changed. | as determined |

## Not failures (reported in the result)

- **Denied tool requests** (`meta.denied`): the CLI refused something outside the allowlist and
  carried on. Shown as a note; it only becomes a failure through `no_usable_output` or
  `invalid_output` if the run produced no valid answer.
- **Head changed** (`outcome: "moved"`) on `ensureWorktree`, and **reused**.

## Classification sources (so a test can force each)

| Reason | Observed signal |
|--------|-----------------|
| `copilot_not_installed` | `resolveExecutable("copilot")` finds nothing, or finds only a wrapper; spawn `ENOENT` |
| `copilot_not_signed_in` | stderr `Error: No supported model available`, exit 1, no `session.error` (probe P3); config has no login |
| `model_unavailable` | `session.error` message `Model "…" is not available.` (probe P2) |
| `timeout` / `cancelled` / `output_too_large` | the runner's own timers and counters |
| `push_*` | git stderr patterns in research R9, matched case-insensitively |
| others | git exit codes and the checks named in the table |
