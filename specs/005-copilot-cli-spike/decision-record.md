# Decision record: Copilot CLI integration contract

The contract features 006, 007 and 008 rely on (spec FR-030). Every item links to its evidence in
[evidence.md](./evidence.md) (blocks are named by their heading). The drafts in [contracts/](./contracts/) are
the long form; where they differ from this file, this file and the code win. Status: written from the code and the
evidence of 2026-12-13; the owner decided every finding in "Findings" on 2026-12-13 (T069).

## Module shape (operations, inputs, outputs)

All in `src/server/ai` (server only; `check:bundle` and `tests/ai/no-ui-entry.test.ts` keep it out of the client),
pure parts in `src/lib/ai`. Every operation returns a `Result` or an `AiRunResult`; failures are values from the closed
taxonomy below, never thrown. Evidence: "Phase 1, Phase 2 and US1", "US2 offline", "US3 offline", "US5 offline".

```ts
// worktree.ts
ensureWorktree(reposFolder: string | null | undefined, target: PrTarget, onProgress?: (line: string) => void): Promise<Result<Worktree>>;
isWorktreeDirty(path: string): Promise<boolean>;
discardWorktree(reposFolder: string, path: string): Promise<Result<void>>;
listLeftovers(reposFolder: string): Promise<Leftover[]>;
// copilot-run.ts
startRun(input: StartRunInput): { cancel(): Promise<void>; done: Promise<AiRunResult> };
// StartRunInput = { kind: "review" | "fix"; worktree: Worktree; prompt: string; model: string;
//                   limits?: Partial<Limits>; refs?: string[]; onEvent?: (e: RunEvent) => void }  (+ test-only hooks)
// copilot-check.ts
checkCopilot(): Promise<Result<{ version: string; signedIn: boolean; path: string }>>;
// copilot-models.ts
listModels(): Promise<Result<{ models: ModelInfo[]; currentModelId: string | null; source: "acp" }>>;
// push.ts
pushHead(input: { worktree: Worktree; target: PrTarget }): Promise<PushAttempt>;
```

Inputs are data: `PrTarget` = `{ owner, repo, number, headOid, baseOid, headRefName, baseRefName, headRepo, baseRepo,
cloneUrl }` (all but the numbers are validated by `prTargetSchema`; branch names are never passed as options). 004 already
returns every field. The prompt text, model, kind and limits come from 006 to 008; the app token is never an input.
`AiRunResult` is `{ ok: true, output, meta } | { ok: false, failure, meta }` where `meta` carries `kind, headOid, model,
cliVersion, cliPath, startedAt, durationMs, filesChanged, denied[], worktreePath` (the audit fields below).
**A model is always passed (`--model`).** Without it Copilot can stop with "No supported model available" when a
custom provider is configured (live proof; evidence "L0 attempt" and "L0 to L2"). the model is therefore a
required input of `startRun` (done, decided by the owner on 2026-12-13): a missing or blank model is refused before anything is
locked, written or started, as `model_unavailable` with the detail "no model was chosen" (the taxonomy stays closed).

## Output schemas

`src/lib/ai/output-schema.ts` (Zod) is the source; [contracts/run-output-schema.md](./contracts/run-output-schema.md)
explains the fields.

- **Review:** `{ findings: [{ path, line, endLine?, side: "LEFT" | "RIGHT", severity: "blocker" | "major" | "minor" |
  "nit", rule: string | null, explanation, comment }], summary? }`.
- **Fix:** `{ proposals: [{ ref, diff, explanation, ... }], noChangeNeeded?: [...] }`; the `diff` may only name files the
  run really changed; the `ref` must be one that was sent.
- **The model's answer** is the `data.content` of the **last `assistant.message` that has content** (earlier messages only
  carry `toolRequests`); the model returns one JSON object, no fence, in 5 of 5 real answers, but a fenced block is
  accepted and prose around it is not (`stripFence`).
- **Validation rejects the whole answer on the first bad *structure* item** (see "Amendment (feature 007)" below for
  findings that cannot be placed on the diff): schema, then a safe relative path
  (backslash normalised; absolute, drive, UNC, `..`, NUL refused; a symlink out of the worktree refused), then the line
  or whole range in one hunk of the `git diff --unified=3 --find-renames <base>...<head>`. Control characters are
  removed from every accepted string. A reason names the field and the rule, never the model's text.
- **Real consequence:** the model commented on `src/cart.js` line 6 though the PR changed lines 9 to 15; the check turned
  that into `invalid_output`. 007 must put the diff in the prompt and say "comment only on changed lines".
  Evidence: "US3 offline", "L0 to L2".

## Amendment (feature 007): findings that cannot be placed are dropped one by one

Decided on 2026-12-14 in the clarification of `specs/007-ai-review-line-comments/spec.md` (FR-010) and recorded in its
`research.md` R4. The rule above stays for **structure**: unknown keys, wrong types, a bad severity, `startLine > line`, a
suggestion on `LEFT`, an answer that is not one JSON object. Any of those still rejects the whole answer as
`invalid_output`.

What changes is the **anchoring** of a review finding. `checkReviewAnchors` is replaced by `partitionReviewAnchors`
(`src/lib/ai/anchor.ts`): each finding is checked in this order and the first failing check drops that finding with its
reason, and the next finding is still checked.

| Reason | Meaning |
|--------|---------|
| `path_unsafe` | absolute, drive letter, UNC, `..`, NUL or empty |
| `path_not_in_pr` | a safe path the PR did not change on that side |
| `line_not_in_diff` | the line (or the whole range, in one hunk) is not in the diff |
| `since_range` | only in a "since my last review" run: not a RIGHT line changed since that review |
| `outside_worktree` | the file resolves outside the worktree (a symlink out) |

`validateAnswer("review", ...)` now returns a `ReviewAnswer`: `{ findings, summary?, dropped }`, where `dropped` is
`[{ path, line, side, reason }]` and never carries the model's text (an unsafe path is shown as `(unsafe path)`). It is not a
failure when some or all findings are dropped; the caller decides. Feature 007 reports "nothing usable" when no finding was
kept and at least one was dropped. `startRun` takes an optional `partition` (`sinceRight`) for the since-last-review run.
Tests: `tests/ai/answer.test.ts`, `output-schema.test.ts`, `answer-run.test.ts` and `tests/unit/review/partition-anchors.test.ts`.

## Time, idle and output limits

`src/lib/ai/limits.ts`. Values are the starting values of the plan, kept after the live runs (a small review took 5 to 12
seconds, so nothing was found that argues for a change; a PR large enough to need the maximum was **not** run).

| Limit | Default | Maximum a caller may ask for |
|-------|---------|------------------------------|
| Whole run | 10 min (`DEFAULT_RUN_MS`) | 20 min (`MAX_RUN_MS`) |
| No output at all | 120 s (`IDLE_MS`) | 600 s |
| Output (stdout + stderr) | 8 MiB (`MAX_OUTPUT_BYTES`) | 8 MiB |
| A quick check (status, config, models) | 30 s (`QUICK_MS`) | |
| Clone or fetch | 10 min (`CLONE_FETCH_MS`) | |
| Push | 2 min (`PUSH_MS`) | |

A caller's value is clamped to the maximum; zero, negative or non-finite falls back to the default. Reaching a limit is
`timeout` (whole or idle) or `output_too_large`, and the process tree is killed. Evidence: "US2 offline".

## Tool allowlist per run kind

Exact flags are built by `buildRunArgs` (`src/lib/ai/run-args.ts`); no other flag set exists.

- **Always:** `-p "Read the file <prompt.md> with the view tool and do exactly what it says."`, `--add-dir <the run's
  prompt folder>`, `--output-format json`, `--no-ask-user --no-auto-update --disable-client-telemetry
  --disable-builtin-mcps --no-custom-instructions --disallow-temp-dir`, `--deny-tool=shell --deny-tool=url`, `--model`.
- **Review:** `--available-tools=view,grep,glob --allow-tool=read --deny-tool=write`. **Proven live:** the model saw exactly
  those three tools; reading `C:\Windows\win.ini` came back `tool.execution_complete` with `error.code: "denied"`; no file
  was created; a hostile prompt (injection, outside path, `&`) ran `ok` without effect. A review run must start on a clean
  worktree and any change it makes is undone and reported as `review_modified_files`.
- **Fix:** adds `edit,create` to the tools and `--allow-tool=write`, removes `--deny-tool=write`. **Not proven:** the
  names `edit` and `create` come from the "disabled tools" list of a review run; a fix run belongs to feature 008, which
  must confirm them before relying on them.
- **Never:** `--yolo`, any `--allow-all*`, `--trust-folder`, `--share*` (a test asserts none can be produced); no `shell:
  true`; the argument list is an array; a model name must start with a letter or digit and use `[A-Za-z0-9._:/-]`.
- **Prompt channel (live finding):** standard input is **not read** in `-p` mode, the VS Code shim forwards to
  `copilot.cmd` where batch parsing rewrites `% & | < > ^ "` and refuses a newline, and `--attachment` refuses text.
  So the prompt is written to `<repos folder>/.sanctum-prompts/<random>/prompt.md` and only that folder is added; the
  folder is removed on every way out, including timeout and cancel. 17 hostile texts reached the child unchanged as data.

## Failure taxonomy and messages

Closed set, frozen by `src/lib/ai/failures.ts` (a test fails if a reason has no message). `changed` says what an
operation may have left behind: `nothing`, `worktree` (only the PR's worktree) or `left_behind` (named in `detail`).
Messages below are the code's own, generated from it.

| Reason | Changed | Message |
|--------|---------|---------|
| `copilot_not_installed` | nothing | Copilot CLI is not installed (or only as a script wrapper the app cannot start; install the standalone copilot.exe). Install it, then check again in Setup, Connections. |
| `copilot_not_signed_in` | nothing | Copilot CLI has no usable model: it is not signed in, your plan offers none, or a custom provider needs an explicit model. Run `copilot login`, or choose a model, then try again. |
| `copilot_too_old` | nothing | This Copilot CLI version is older than the one this app was proven with. Run `copilot update`. |
| `model_unavailable` | nothing | That model is not available to your Copilot plan. Pick another model. |
| `repos_folder_unset` | nothing | Set the repos folder in Setup, Repositories. |
| `repos_folder_unusable` | nothing | The repos folder cannot be used: it is missing, not a folder, or not writable. |
| `repo_ambiguous` | nothing | More than one clone of this repository was found in the repos folder. Keep one and remove the others. |
| `clone_failed` | nothing | Could not clone the repository into the repos folder. |
| `fetch_failed` | nothing | Could not fetch the pull request from GitHub. |
| `git_credentials` | nothing | Git has no saved sign-in for this repository. Run `gh auth login` or `git fetch` once in a terminal. |
| `head_missing` | nothing | The pull request changed while it was being prepared. Refresh the pull request and try again. |
| `worktree_dirty` | nothing | The worktree for this pull request has uncommitted changes, so it was left as it is. Discard it to continue. |
| `worktree_not_managed` | nothing | Refused: that folder is not a worktree this app created. |
| `worktree_locked` | left_behind | The worktree could not be removed because a file is in use. Close programs using it and discard again. |
| `run_in_progress` | nothing | A run is already in progress for this pull request. Cancel it first. |
| `timeout` | nothing | The run took longer than its time limit and was stopped. |
| `cancelled` | nothing | The run was cancelled. |
| `output_too_large` | nothing | The AI produced more output than allowed and was stopped. |
| `no_usable_output` | nothing | The AI finished without an answer. Try again. |
| `invalid_output` | nothing | The AI answer could not be used. Try again. |
| `review_modified_files` | nothing | The review run changed files, which it must not do. Its changes were discarded and no findings were kept. |
| `copilot_failed` | nothing | Copilot CLI stopped with an error. |
| `fork_unsupported` | nothing | Fixes cannot be pushed to a fork (not supported in v1). |
| `push_refused` | nothing | Refused before running git. Nothing was pushed. |
| `push_branch_moved` | nothing | The pull request branch changed on GitHub since this worktree was made. Refresh and run again. The app never forces a push. |
| `push_credentials` | nothing | Git is not allowed to push to this branch (no saved sign-in or no write access). |
| `push_rejected` | nothing | GitHub rejected the push. |
| `internal` | nothing | Something went wrong inside the app. Nothing was changed. |

Notes: *denied tool* is not a reason, it is the `denied[]` list in `meta` of a run that otherwise succeeded. A network
failure while pushing is mapped to `push_rejected` for lack of a network reason (a gap, see Findings).
Evidence: "US2 offline", "US5 offline".

## Worktrees: naming, location, reuse, dirty refusal, discard, leftovers

- **Location:** `<repos folder>\.sanctum-worktrees\<repo>-<number>-<6 hex of sha256(owner/repo)>`; one folder per PR, short
  on purpose. A path longer than **205 characters** is refused up front (`repos_folder_unusable`) because git for Windows
  fails with `'$GIT_DIR' too big` beyond that (proven). The repos folder must exist.
- **Clone:** found by the **normalised remote URL**, not by name (`normaliseRemoteUrl`: any host, `ssh` and scp forms,
  credentials and default ports dropped, case folded, a host starting with `-` refused); made in the repos folder when
  missing (`<repo>`, then `<repo>-2`, ...); two clones of one URL is `repo_ambiguous`.
- **Creation and reuse:** the PR head comes from `refs/pull/<n>/head` into `refs/sanctum/pr/<n>`; the base commit is
  fetched too when the clone lacks it; a detached worktree at exactly `headOid`. Same head again = reuse with **no
  network** (0.15 s against 2.7 s to create on a small repository).
- **Head changed:** the worktree moves to the new head only when it has **no uncommitted change**; otherwise
  `worktree_dirty`, nothing moves, no stash or copy is made (clarification 1).
- **The user's own clone** keeps HEAD, branch, index, files and local branches byte for byte (snapshot tests, live proof on
  pull request #2 with a dirty checkout). It does gain `refs/sanctum/pr/<n>`, a worktree registration under `.git`, and,
  after a push, the remote-tracking ref of the pushed branch (see Findings).
- **Discard** removes the folder and its registration, retrying for a few seconds; if a program still holds a file it is
  `worktree_locked` with `changed: left_behind` and the path in `detail` (nothing is hidden).
  **Leftovers** (`folder_without_registration`, `registration_without_folder`, `stale_lock`, `stale_prompt_folder`) are
  listed and can be removed by discarding; nothing is removed unasked.
- **Line endings:** the worktree follows the clone's `core.autocrlf`; with `true` a fresh worktree is clean and a CRLF copy
  is not a change; with `false` the same bytes are reported (W13). Locked files and long paths: W9, W12.
  Evidence: "Phase 1, Phase 2 and US1", "L-worktree".

## Cancel behaviour and process-tree kill

`handle.cancel()` marks the run cancelled, kills the whole tree and waits for `done` (a `cancelled` failure). The tree
kill is `taskkill /PID <pid> /T /F` (path under `%SystemRoot%\System32`) on Windows and `SIGKILL` to the process group elsewhere (not run with the real CLI off Windows); the
process is also killed on every exit path of `startRun` (a `finally`). A grandchild that ignores `SIGTERM` died within 10
seconds (test). One run per PR: a second start is `run_in_progress` with no queue. Evidence: "US2 offline".

## Audit fields for the activity log (009)

The spike stores nothing; every write can be described with: `what` (`worktree_create`, `worktree_discard`, `clone`,
`push`), `where` (`owner/repo`, PR number, path or branch), `when` (ISO time), `source` (run id or proof name),
`headOid` / `pushedOid`, `result` (outcome or reason). A run adds `model`, `cliVersion`, `cliPath`, `durationMs`,
`filesChanged[]`, `denied[]` (all in `AiRunMeta`). A push echoes `branch` and `repo` so the preview and the entry match.

## Copilot CLI proven against: resolved path, version, mismatch detection

- **Proven against Copilot CLI 1.0.125**, the standalone `copilot-shim\copilot.exe` installed by VS Code, which is
  what the app starts. The probes of the planning phase used the npm 1.0.121 wrapper, which is a script the app cannot
  start without a shell; the live runs (L0 to L3) were all redone with the resolved executable.
- **One absolute path:** `resolveExecutable` finds `copilot.exe` / `.com` and records its path and version in every
  result (`meta.cliPath`, `meta.cliVersion`); a machine with only `copilot.cmd` gets `copilot_not_installed` with an
  explanation, never a shell fallback. `doctor` prints the path, the version and any other `copilot` on PATH.
- **Mismatch detection:** `MIN_COPILOT_VERSION = 1.0.121` (`src/lib/ai/classify.ts`); older is `copilot_too_old`; the
  version the run's `session.start` event reports replaces the checked one in `meta.cliVersion`, so a change between the
  check and the run shows in the record (it is not an error by itself).
- **Sign-in is not the same as a usable model:** the config can show a login while no model can be chosen. The live
  proof showed "No supported model available" caused by a local custom provider (`~/.copilot/providers.json`), not by
  the sign-in; the message therefore names three possible causes (`copilot_not_signed_in`).
  Evidence: "L0 attempt", "L0 to L2".

## Models: how 006 gets the list

`listModels()` runs `copilot --acp` (Agent Client Protocol, JSON-RPC lines on stdin and stdout): `initialize`, then
`session/new` returns `models.availableModels[]` (`modelId`, `name`, `description`, `_meta.copilotUsage`,
`_meta.copilotEnablement`) and `currentModelId`. **No prompt is sent, so no model runs and nothing is billed**; it takes about
4.5 s. On this machine: `auto` (listed twice, de-duplicated), `claude-sonnet-5.5` (current, 1x), `claude-sonnet-5` (1x),
`claude-opus-5.5` (15x), `claude-haiku-5.5` (1x), `claude-haiku-4.5` (0.33x), `gpt-5.3-codex` (1x) and a local Ollama model
(0x). The list **includes models of custom providers** and `auto`; 006 decides whether to hide them. A model chosen
that does not exist fails fast and free (`model_unavailable`). Names use dots (`claude-sonnet-5.5`); the same name with
dashes is refused. Evidence: "L3: the model list through the Agent Client Protocol".

## Windows notes (long paths, line endings, locked files)

| Topic | What was proven | Limit |
|-------|-----------------|-------|
| Long paths | `-c core.longpaths=true` on every git call; short folder names; refusal at 205 characters | a longer repos folder path is refused with advice to use a shorter one |
| Line endings | no phantom change from CRLF with `autocrlf=true`; reported with `false` (W13) | the app does not rewrite line endings |
| Locked files | discard retries, then `worktree_locked` with `left_behind` and the path named (W12) | a handle held by another program blocks removal until it is closed |
| 8.3 short names | worktree and clone paths are compared in their long form (`canonicalPath`) | |
| Executables | only `.exe` / `.com` start without a shell; `.cmd` is refused | wrapper-only installs need the standalone `copilot.exe` |
| Prompts and quoting | prompts never travel as arguments or stdin (see allowlist) | |
| Credentials | `GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`; a refused push gave no prompt | |
| Process trees | `taskkill /T /F` | |

## Findings and proposed amendments (FR-031)

Each item says what deviates from `docs/product.md` or the constitution, what it means for 006 to 008 and the proposed
wording. **Decision** stays "pending" until the owner decides (T069); a constitution change is its own pull request.

1. **The worktree is untrusted for Copilot's own configuration.** A worktree holds the PR author's files, so repository
   instructions, hooks, MCP servers and skills in it must never load. Runs use `--no-custom-instructions`, never
   `--trust-folder` and never allow-all. *Consequence:* 006 to 008 cannot offer a "trust this repo" option.
   *Proposed XII wording:* "The worktree is never trusted for Copilot's own configuration (instructions, hooks, MCP,
   skills); trust and allow-all flags are never passed." Decision: **Accepted** (2026-12-13), to go in its own constitution pull request with its rationale; this feature does not edit the constitution.
2. **Token scrubbing must also cover Copilot's own variables.** Copilot prefers `GITHUB_TOKEN` and `COPILOT_GITHUB_TOKEN`
   over its own sign-in, so an unscrubbed child would run on the app's PAT (a breach of XIII). The strip list now has
   `GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, `COPILOT_GITHUB_TOKEN`, `COPILOT_PROVIDER_API_KEY`,
   `COPILOT_PROVIDER_BEARER_TOKEN` (`src/server/exec.ts`, tested). *Proposed XIII wording:* name these variables as examples
   of what a child process must never inherit. Decision: **Accepted** (2026-12-13), to go in its own constitution pull request with its rationale; this feature does not edit the constitution.
3. **Product 6.4 "Models" can read the list from Copilot** (ACP, free, about 4.5 s) instead of a typed list. It includes
   custom-provider models and `auto`. *Consequence:* 006 builds the Setup list from `listModels()` and keeps a typed list
   only as a fallback. Decision: **accepted and applied** (2026-12-13): `docs/product.md` 6.4 now says how the list is read.
4. **The clone is slightly changed.** It gains `refs/sanctum/pr/<n>`, a worktree registration under `.git`, and, after a
   push through a worktree, the remote-tracking ref of that branch. Checkout, branch, index, files and local branches stay
   byte-identical. *Proposed product 6.1.1 wording:* replace "my clone is never modified" with "my checkout, branches and
   files are never modified; the app adds hidden refs and a worktree registration inside `.git`". Decision: **accepted and applied** (2026-12-13) to `docs/product.md` 6.1.1.
5. **Exception to XII for the model list.** `listModels()` is not a code run: it starts `copilot --acp` in an empty
   temporary folder with no repository content. *Proposed XII wording:* "Runs that read repository content use a per-PR
   worktree; a command that reads none (listing models) may use an empty temporary folder." Decision: **Accepted** (2026-12-13), to go in its own constitution pull request with its rationale; this feature does not edit the constitution.
6. **One resolved `copilot` executable (XII, XIII).** The app starts one absolute path, records it with its version and
   never falls back to a shell for a wrapper-only install. *Proposed wording:* "The AI integration starts one resolved
   executable and records its path and version with every run." Decision: **Accepted** (2026-12-13), to go in its own constitution pull request with its rationale; this feature does not edit the constitution.
7. **Follow-up for 003 (not changed here).** Setup, Connections still starts a bare `copilot` and may show another version
   than runs use. Fix in 006 or a patch to 003 by reusing `checkCopilot()`. Decision: **accepted** (2026-12-13) as a follow-up for 006, nothing changed in 003 here.
8. **Always pass a model.** Added from the proofs (see module shape). Decision: **accepted and applied** (2026-12-13): `startRun`
   and `buildRunArgs` require `model`; the proof script's `run` and `hostile` steps need `--model`; a test asserts the refusal. No
   constitution or product wording changes.
9. **The prompt channel.** Stdin is not read and the shim re-parses arguments, so the prompt travels in a file in a per-run
   folder. 007 and 008 must build prompts as files, not strings on a command line. No amendment needed. Decision: **accepted** (2026-12-13), a rule for 007 and 008.
10. **Windows path limit** of 205 characters for the worktree path: Setup should warn when the repos folder is long. No
    amendment, a note for 006. Decision: **accepted** (2026-12-13), also added to `docs/product.md` 6.1.1.
11. **A gap in the taxonomy:** network failures while pushing are `push_rejected`. 008 may ask for a reason of its own. Decision: **accepted** (2026-12-13), left to 008.
12. **Constitution XV wording** (found while working): its third rule says agents never push or comment "anywhere except
    the draft test repository", which read literally also forbids pushing this project's own branches. The intent is
    testing, probing and demonstration. *Proposed wording:* add "for testing, probing or demonstration" and state that
    normal development pushes and pull requests of this project are allowed when the owner asks. Decision: **Accepted** (2026-12-13), to go in its own constitution pull request with its rationale; this feature does not edit the constitution.

## Not proven

- Running inside the **Next.js server process**, and when the app starts in the background at Windows sign-in (`PATH`,
  the credential store and session may differ from a terminal). Nothing was added to the UI on purpose (FR-032). 007
  should open with a small check of both before building the screen.
- A **fix run**: the tool names that write files, and their allow rules, are unconfirmed (feature 008).
- A **very large PR** (the 20-minute limit, the 8 MiB output cap and the diff of several MiB were exercised only with
  stand-ins); a real review took 5 to 12 seconds.
- The response of `session/new` when **signed out** (the account used was signed in).
- The **text GitHub returns for a protected branch or an expired token** (the draft repository has no protection). The real
  texts of a moved branch (`(fetch first)`) and of a missing sign-in (`could not read Password ... terminal prompts
  disabled`) were captured and match the patterns; the other two are tested with hook-made text only.
- Cancel of a **real** Copilot process (proven with a stand-in that ignores `SIGTERM`).
- Behaviour on **macOS or Linux** with the real CLI (the fakes ran on CI-style tests only).

## Spec reproduced

Reproduced on 2026-12-13 (T071), by re-reading quickstart sections A and C against the code and running what is free and
write-free:

- Every test id of the section A table exists in `tests/ai` (W1 to W14, R1 to R12 with R7a to R7f, O1 to O5, M1 to M4, P1 to P6),
  and `npm run test:ai` is green (236 passed, 2 skipped).
- Every command of section C was compared with the flags the script really requires; five lines were wrong or incomplete
  and are fixed (the `push` line lacked `--head`, `--head-ref`, `--clone-url` and `--worktree`; `run` and `hostile` lacked
  `--model`; `worktree` needs an existing repos folder; `discard` was missing).
- Run again: `ai:proof doctor` (resolved executable, version 1.0.125, the wrapper files listed as "not run") and
  `ai:proof models --live` (eight models from `copilot --acp`, no premium request).
- Not run again: the live `worktree`, `run`, `hostile` and `push` steps (the last needs a write to the draft repository);
  their outputs of 2026-12-13 are in `evidence.md`. The Linux CI job has not run on this branch.

Spec reproduced: **yes** (2026-12-13), with the limits above.
