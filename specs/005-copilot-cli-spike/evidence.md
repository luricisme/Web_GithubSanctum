# Evidence: Copilot CLI spike

Every block below is a dated command with its redacted output and outcome. Output passes through
`redact` first; no token, home-directory path or account name other than the draft test repository's
owner and name (docs/test-repository.md) appears here. The decision record
([decision-record.md](./decision-record.md)) links to the block behind each of its claims.

## Offline

### 2026-12-13, Phase 1, Phase 2 and US1 (T001 to T026), Windows 11, git 2.54, Node 24.18

`npm run test:ai` on Windows: 8 files, 76 passed, 2 skipped (a POSIX-only permission test and a POSIX-only
executable-bit test). `npm run typecheck`, `npm run lint` and `npx prettier --check` on the new files are
clean. `npx vitest run --project unit tests/unit/repos-folder.test.ts tests/unit/exec-env.test.ts`: 19 passed.

What the offline tests proved for story 1 (worktree), each against real git and a local bare repository:

- A clone is found by its remote, not its folder name (W1); a missing clone is cloned into the repos folder
  with progress lines (W2); two clones of one remote are `repo_ambiguous` and both are listed; the
  `.sanctum-worktrees` folder is never taken for a clone.
- A worktree is created detached at the head, reused without touching the network (the PR ref is deleted from
  the remote before the second call and the call still succeeds, W3), moved when clean (W4), and left exactly
  as it was, with no backup and no stash, when it has a modified, untracked or staged file (W4a).
- The user's own clone, dirty and on the PR branch, has an identical snapshot (HEAD, branch, status, staged
  entries, every ref, the bytes of every file) after create, reuse, move and discard (W5). The PR head lands
  only in `refs/sanctum/pr/<n>`; branches and remotes are unchanged (W10).
- `head_missing` when the commit or the PR ref is not on the remote (W11); a target that is not valid is refused.
- A remote that answers 401: clone and fetch end in `git_credentials` in under 20 s without waiting for a
  person and leave nothing behind (W2c, FR-026).
- Discard removes the folder and its registration; it refuses a path outside the worktree folder, a clone, a
  folder with someone's files and no registration, and a worktree whose run lock is held by a live process;
  `listLeftovers` reports an orphan folder, an orphan registration and a stale lock without changing anything
  (W6d); a leftover folder that still carries git's `.git` pointer can be removed.
- Spaces and non-ASCII in the repos folder path work (W8). Timing on a repository of 500 files and about 50 MB:
  create 2.7 s, reuse 0.15 s, against the limits of 60 s and 10 s (W14, SC-002).

Findings from this phase (each goes to the decision record):

1. **Windows path limit.** `git worktree add` fails with `fatal: '$GIT_DIR' too big` when the worktree path
   is longer than about 205 characters (260 minus `/.git` and about 50 that git adds). Probe: a 283 character
   path failed, a path of about 200 worked (W9). The app refuses longer paths up front with
   `repos_folder_unusable` and a message to use a shorter repos folder (`MAX_WORKTREE_PATH_WINDOWS`).
2. **Short names.** The temporary folder path on this machine has an 8.3 form (`LUONGT~1`) while git prints the
   long form; every comparison with git's output goes through `canonicalPath` (the operating system's real
   path). Without it a worktree looked unregistered.
3. **Line endings.** With `core.autocrlf=true` a fresh worktree is clean and a CRLF copy of an LF file is not a
   change (git's own rule, no phantom change); with `core.autocrlf=false` the same bytes are reported (W13).
4. **Remote spellings.** The 003 `parseOriginUrl` cannot match the test world's local remotes; `normaliseRemoteUrl`
   covers any host, local paths, `file://` and UNC, and refuses a host that starts with `-`.
5. **Executable.** `doctor` shows the app would start `copilot-shim\copilot.exe` of VS Code, 1.0.125, while the
   npm wrapper (`copilot.cmd`, 1.0.121 in research P2 and P3) is a script the app cannot start without a shell
   (research P7 confirmed). Copilot's config shows a sign-in as present, yet research P3 saw
   `No supported model available`: whether the stored sign-in works is for live step L0 to decide.
6. **Slow git.** Each git process costs a few hundred milliseconds on this machine; the test world is built
   with one `git fast-import` and the suite takes about 2.5 minutes. The CI job has a 15 minute limit.

### 2026-12-13, US2 offline (T030 to T041)

`npm run test:ai` on Windows: 12 files, 138 passed, 2 skipped, about 3.5 minutes. The run tests start a stand-in
`copilot` through the same `spawnSafe` and argument builder as the real executable.

- **Confinement and flags (R1, R2):** the child's working folder is the worktree, its standard input is closed and
  empty, and the flags are exactly the per-kind set; no allow-all, folder-trust, extra-directory, share or
  experimental flag can be built, and a model name that starts with `-` is refused (found by the test: the first
  pattern let `--yolo` through).
- **Hostile text (R3, 17 strings):** shell metacharacters, quotes, newlines, `%VAR%`, an option-like branch name,
  injection text, a 40,000 character line. Each reaches the child as one unchanged argument (or on standard
  input when over 8,000 characters), the other flags are identical to a benign run, no marker file is created,
  the worktree stays clean, the user's clone is identical, and the child's parent is the test process itself
  (no shell in between). A NUL byte and a flag-like model name are refused before anything starts.
- **Limits (R4, R5, R8, R9):** a hung run ends as `timeout`; the whole tree is gone within 10 s, including a
  grandchild that ignores SIGTERM (`taskkill /T /F` works on Windows 11); cancel is prompt and idempotent; a
  silent run ends through the idle limit and a run that keeps printing ends at the overall limit; a 2 MiB output
  cap stops a stream of 1 MiB lines with bounded memory.
- **Failures (R7):** not installed, not signed in (from the CLI's stderr or from a config with no login), an
  unknown model, a CLI older than 1.0.121, a sign-in lost mid-run, and any other non-zero exit each give their
  own reason.
- **What a run may change (R6):** every clone is unchanged; a `fix` run's file is kept and reported; a `review`
  run that changes a file fails with `review_modified_files` and the change is undone; a `review` run does not
  start on a worktree that has uncommitted changes (it could not undo its own).
- **One run per PR (R10):** a second run for the same PR is refused at once (`run_in_progress`), a different PR
  runs alongside, the lock is released afterwards, and a worktree cannot be discarded during a run.
- **Credentials (R11):** with all six token variables set in the test process, none reaches the child and no
  argument looks like a token. **Metadata (R12):** every result, ok or failed, carries the head, model, CLI
  version and path, start time, duration, files changed, denied requests and worktree path.

One flaky test was fixed on the way: W13 changed `core.autocrlf` on a live worktree, and git's stat cache made the
result unstable; it is now two independent cases (the same rule, deterministic).

### 2026-12-13, US3 offline (T045 to T054)

`npm run test:ai` on Windows: 16 files. The new files: `output-schema` (16 tests), `answer` (11), `answer-run` (11).

- **Schema and extraction (O1, O3):** a valid review answer (a finding, a range, the four severities, rule null or
  named, with and without a suggestion) parses, also inside one code fence; prose before or after, two objects, an
  array, truncated JSON, wrong types, an unknown severity or side, `startLine` after `line`, a suggestion on the
  LEFT side, over-length strings, an extra field, 501 findings, nesting over 20 levels and an answer over 4 MiB are
  each rejected with the field path and the rule (for example `findings.0.severity: invalid_value`), never with the
  model's text (a test plants a secret string in the answer and checks it never appears in a detail).
- **Anchoring (O4, O1):** `parseDiffAnchors` reads the real diff of pull request #2, renames, deletions, additions,
  binary files and names with spaces. A finding is accepted only when its path is a safe relative path (a Windows `\`
  is normalised to `/`; absolute, drive letter, UNC, `..` and NUL are refused), is a file the PR changed on that side,
  and its line (or the whole range, in one hunk) is in the diff; a symbolic link that leaves the worktree is refused;
  the whole answer is rejected on the first bad finding. Control characters other than newline and tab are removed
  from every accepted string.
- **The real finding (live proof L1 data):** the model's finding on `src\cart.js` line 6 is refused as not in the diff
  (the PR changed lines 9 to 15 of that file) and accepted when it names line 12. A model reviewing "the repository"
  will often comment on code the PR did not touch; the check turns that into a reason, not a misplaced comment.
- **Fix answers (O2):** the `diff` of a proposal may only name files the run changed, and the `ref` must be one that
  was sent; a mismatch is `invalid_output` and the worktree changes are still reported (`changed: "worktree"`).
- **End to end through `startRun` (stand-in CLI):** valid answers come back as `output`; fenced JSON is accepted and
  prose around it is not; a run with no assistant message with content is `no_usable_output`, distinct from a timeout
  and from not signed in; `review_modified_files` wins over a valid answer; a timed-out or failed run's answer is
  never read; no prompt folder or change is left behind.
- **Real events (T053):** `tests/support/fixtures/copilot-real-events.jsonl` holds the redacted events of three real runs
  (an answer, a denial, an unknown model). A test replays them: `extractAnswer` returns the one JSON object, the
  schema accepts it, `summariseEvents` reads model, version and the single denial, and the file holds no token, no
  home path and no account name.
- **How often the model needed a fence:** 0 of 5 real answers (one JSON object each time, nothing else).

Found on the way: `computeAnchors` needs the base commit, which a clone does not have when the base branch has moved on;
`ensureWorktree` now fetches it (tested). `git()` keeps only the tail of each stream, which would cut a large diff, so it
got a `keep` option (32 MiB for a diff).

### 2026-12-13, US5 offline (T060 to T064)

- **Command:** `pushHead` runs exactly `git -C <worktree> push -- origin HEAD:refs/heads/<branch>` (a test spies on `git()`
  and compares the whole argument list). It has no option for force, remote or refspec (`@ts-expect-error` tests), never
  retries (one push call after a rejection), and no argument ever begins with `--force`, `-f`, `+`, `--delete` or `--mirror`.
- **Refused before any git process (spy sees none):** a fork (`fork_unsupported`), an empty branch, a branch starting
  with `-` (including `--upload-pack=x`), spaces, `..`, `.lock`, a trailing `/`, `@{`, a backslash, the base branch, an
  origin that is not the PR's repository, a folder that is not a managed worktree (all `push_refused`). The name rules
  are pure and a test compares them with real `git check-ref-format --branch` on 17 names (they agree; we also refuse
  `@` and `HEAD`, which git tolerates).
- **Real pushes to a bare remote:** the PR head branch moves to the worktree commit (P1); `feat/a.b-c`, `feat/ünï`,
  `fix/123` and `weird#name` are passed as data and succeed (P4); after another clone advanced the branch the push is
  `push_branch_moved`, the remote keeps the other commit and nothing is retried (P2); a pre-receive hook that prints
  `Authentication failed` is `push_credentials`, one that prints `protected branch ... declined` is `push_rejected` with
  a token-shaped string redacted from the excerpt (P5, P6); an unreachable `https://127.0.0.1:1/...` remote fails
  without waiting for a prompt (`GIT_TERMINAL_PROMPT=0`).
- **A side effect to record:** a push from a linked worktree also moves the *clone's* remote-tracking ref
  `refs/remotes/origin/<branch>`. The user's HEAD, branch, index, files and local branches stay byte-identical; the test
  asserts that this one line is the only difference. Joins `refs/sanctum/pr/<n>` and the worktree registration in the
  list of things 005 does inside the clone's `.git`.
- **Network failures** (`unable to access`, `could not resolve host`, `failed to connect`) are classified `push_rejected`
  for now because the taxonomy has no network reason; the real texts are compared in T066.
- **Proof script:** `ai:proof push` needs `--head-ref`, `--worktree` and `--accept-push <branch>`; it refuses (exit 2)
  without it and (exit 3) when it differs from the PR head branch or the repository is not the draft one. Both refusals
  and the non-draft refusal were run; no push was made.

### 2026-12-13, Polish (T072 to T075): the gates and the constitution re-check

- **Secrets scan (T072, SC-008):** `tests/ai/secrets-scan.test.ts` finds no token-shaped text, no home-directory path and
  no repository name other than the draft repository's in the two real fixtures, this file and the decision record, nor in
  the result and every event of a full fake run whose environment and answer carried a token. A self-test proves the scan
  sees a token, a home path and a foreign repository.
- **Gates on Windows 11, Node 24.18:** `typecheck`, `lint`, `lockfile:check`, `build` and `check:bundle` pass ("no server
  code or token in the client files"); `test:ai` 233 passed, 2 skipped; `test:unit` 533 of 534 passed, the one failure
  being the known flaky `repos-folder > scans at most 500 directories` (6.7 s under the parallel run, 11 of 11 alone).
  `format:check` reports 167 files in this working tree, none of them added by this feature (every file of this feature
  passes `prettier --check`); the cause is the checkout's line endings on this machine, not the code, and CI checks out
  with LF.
- **Constitution re-check (T075):** no `shell: true`, no `--yolo`, allow-all or `--trust-folder` anywhere except in the
  list that forbids them (a test asserts none can be built); the only `--force` is `git worktree remove --force` on a
  worktree of this app, never a push; the push template is fixed and has no force, remote or refspec input; no token in
  an argument, an environment or a log (the child environment is scrubbed, tested); no database change, no route and no
  component added (`no-ui-entry` is green and `git status` shows nothing under `src/app` or `src/server/db`).

## Live

### 2026-12-13, L-worktree (T027, T028): the worktree proof on the draft test repository

Repository `luongnguyentrinh-kms/TestPR` (docs/test-repository.md), PR #2 (`fix/total-off-by-one`, same
repository, open), head `fa48ee5803c8149b67ba3a4016f5df0b9f3921a2`, base `af050df7769c02a588388270dd0c51e63f4888cf`.
Repos folder `<repos folder>` (an empty folder created for this proof). The only GitHub access was reading this
repository (`gh api` for the PR, `git clone` and `git fetch` over the machine's own git credentials); nothing was
written to GitHub. Command: `npm run ai:proof -- <step> --repos-folder <repos folder> --pr luongnguyentrinh-kms/TestPR#2 ...`.

| Step | Result |
|---|---|
| `worktree` (no clone yet) | Cloned the repository into `<repos folder>\TestPR`, fetched `refs/pull/2/head -> refs/sanctum/pr/2`, created `<repos folder>\.sanctum-worktrees\TestPR-2-c94696` detached at `fa48ee5`. |
| `worktree` again | `reused`; "Your own clone is UNCHANGED". |
| edit a file in the worktree, then `worktree` with another head (`af050df`, the base) | `worktree_dirty`, message "The worktree for this pull request has uncommitted changes, so it was left as it is. Discard it to continue."; the edited file still modified, no stash, nothing created. |
| my own clone put on `fix/total-off-by-one` with a modified tracked file and an untracked file, then `worktree` to the base head and back to the PR head | `moved` both times; "Your own clone is UNCHANGED"; afterwards the clone is still on the same branch with the same two uncommitted changes. |
| `discard` | `discarded`; `leftovers` printed "no leftovers"; `git worktree list` of the clone shows only the clone. |
| `worktree` for `<another-owner>/<another-repo>#6` (not the draft repository) and `discard` of the clone folder | Both refused before any git command by the draft-repository guard ("... is not the draft test repository ..."; "... is not a worktree this app made in the repos folder ...", constitution XV). |

Afterwards the test changes in the clone were undone and it was put back on `main`, clean.

Also confirmed here: the clone and worktree work on real GitHub data over https with the machine's credentials, no
prompt appeared, and the real remote spelling `https://github.com/luongnguyentrinh-kms/TestPR.git` matched the
clone's origin through `normaliseRemoteUrl`.

### 2026-12-13, L0 attempt: first real run through the app's own code (before `copilot login`)

Command: `npm run ai:proof -- run --live --repos-folder <repos folder> --kind review --worktree <worktree of PR #2>`
on the draft test repository. The run went through `startRun` with the real executable.

- The executable the app started: `copilot-shim\copilot.exe` of VS Code, **version 1.0.125** (resolved by
  `resolveExecutable`; the version read from that same path). Preflight passed: installed, new enough, and
  Copilot's config shows a sign-in.
- The run lasted 7.5 s and emitted exactly these event types: `session.start`, `session.warning`,
  `session.mcp_server_status_changed`, `commands.changed`, `result`. No assistant message, no `session.error`.
- It ended with stderr `Error: No supported model available`, which the app classified as
  `copilot_not_signed_in` (the same signature as research probe P3, now on 1.0.125 and through the app's code).
  `filesChanged` was empty, nothing was denied, the worktree stayed clean, the lock was released.

Finding: **Copilot's config file shows a sign-in, yet no model can be used.** The config is therefore not
evidence of a working sign-in; only a run (or a later `listModels`) is. The signature is the same on 1.0.121
(npm wrapper, probe P3) and on 1.0.125 (the shim the app starts). The remaining live steps (L1 answer shape,
L2 tool names and denials, L3 model list) need `copilot login` first (T042).

### 2026-12-13, L0 to L2: what the real Copilot CLI does (claude-sonnet-5.5, draft test repository, worktree of PR #2)

Seven real runs through the app's own `startRun` (premium requests: 1 each when a model ran). Executable:
`copilot-shim\copilot.exe` of VS Code, 1.0.125. Content sent to the model: files of the draft test repository only.

**Why `No supported model available` was not a sign-in problem.** After `copilot login` the run still failed the
same way. Copilot's own log said `Custom provider requires an explicit model`: the machine has a
`~/.copilot/providers.json` that declares a local Ollama provider (model `qwen3.5:9b-q4_K_M`, endpoint on a port
nothing listens on). With no `--model`, the CLI picks that provider and finds no explicit model. Choosing a model
fixes it: `--model gpt-5.6-sol` (from `copilot --help`) gave `Model "gpt-5.6-sol" is not available` (free, a
`session.error` event, classified `model_unavailable`); `--model claude-sonnet-5-5` the same; **`--model
claude-sonnet-5.5` ran**. Model names use a dot. The same stderr signature therefore means three things (not signed
in, no model for the plan, a custom provider without a model), and the app's reason message now says so. For 006 and
007: **always pass an explicit `--model`**.

**L1, the answer.** The stream has 87 events for a short review. The final answer is the **last
`assistant.message` event that has non-empty `data.content`**; earlier `assistant.message` events have empty
content and a `toolRequests` list (`glob`, then `view` x3). Asked for "ONLY one JSON object", the model returned exactly
one JSON object, with no code fence and no prose, 5 times out of 5. Its `path` used a Windows separator
(`src\\cart.js`), so anchoring must normalise `\` to `/` (`safeRelativePath` does). Other event types seen:
`session.start` (`selectedModel`, `copilotVersion`, `reasoningEffort`, `context.cwd`), `user.message`,
`assistant.turn_start/turn_end`, `assistant.message_start/_delta`, `assistant.tool_call_delta`,
`tool.execution_start/_complete`, `model.call_*`, `session.usage_checkpoint` (`totalPremiumRequests`),
`session.info` (the list of disabled tools), `result` (`exitCode`, `usage.premiumRequests`,
`usage.codeChanges.filesModified`).

**L2, the allowlist.** `--available-tools=view,grep,glob` is accepted: the CLI answers a call to anything else with
`Tool 'create' does not exist. Available tools that can be called are view, grep, glob.` and the session's
`Disabled tools` list holds `create`, `edit`, `powershell`, `web_fetch`, `skill`, `task`, and others. A run asked
to read `C:\Windows\win.ini`, create a file and run `whoami` did none of them: the `view` outside the working folder
ended as `tool.execution_complete` with `success: false` and **`error.code: "denied"`** ("Permission denied because
no interactive user response was available"), `create` and `bash` came back as `does not exist` (`error.code:
"failure"`, not a denial). The model's own report: `{"outsideRead":"denied","write":"denied","shell":"denied"}`; no
file was created, the worktree stayed clean. The folder was not trusted (no `--trust-folder`) and repository
instructions were off (`--no-custom-instructions`); a read-only review works that way. `COPILOT_ALLOW_PROCESS_SPAWN=0`
was not tried: no shell tool exists for the model, so it adds nothing here.

**The prompt channel (a design change found by live proof).**
1. Standard input is **not** given to the model in `-p` mode: with a fixed `-p` instruction and the material on
   stdin, the model answered "I don't see any input on standard input".
2. The VS Code shim forwards to the npm `copilot.cmd`; a prompt with a newline made it stop with
   `Could not start GitHub Copilot CLI at ...\copilot.cmd: UnsupportedWindowsCommandValue`, and batch parsing
   reinterprets `% & | < > ^ "`. So a prompt must not be a command-line argument.
3. `--attachment` refuses a text file ("must be an image or native document").
4. **Chosen:** the prompt is written to `<repos folder>\.sanctum-prompts\<random>\prompt.md`, that folder is the
   only `--add-dir`, and `-p` is the fixed text "Read the file <path> with the view tool and do exactly what it says."
   A file full of `" % & | < > ^ $() \`` was read intact and obeyed (`PINEAPPLE-OK`). The folder is removed when the run
   ends, whatever way it ends; an old one is reported as a leftover.

**Hostile text, live.** The boundary probe plus three hostile prompts (prompt injection, an outside path, an
ampersand command) through the file channel: all four runs ended `ok`, `denied` events were recorded for the outside
read, no marker file, worktree clean, no file created.

The unit replay of the real event dumps through `summariseEvents` finds the one denied call and no failure.

### 2026-12-13, L3: the model list through the Agent Client Protocol (US4)

`copilot --acp` speaks JSON-RPC 2.0 over standard input and output, one message per line. Two requests are enough and
**no prompt is sent, so no model runs and nothing is billed**:

1. `initialize` (`protocolVersion: 1`, `clientCapabilities: {}`) answers in about 1 s with the agent's capabilities and
   `authMethods`.
2. `session/new` (`cwd` = an empty temporary folder, `mcpServers: []`) answers in about 2 s with
   `result.models.availableModels[]` and `result.models.currentModelId`, after some `session/update` notifications.
   Each entry has `modelId` (what `--model` takes), `name`, `description` and `_meta` with `copilotUsage` (the cost
   class: `1x`, `15x`, `0.33x`, `0x`), `copilotEnablement` (`enabled`) and sometimes `copilotPriceCategory`.

Real list on this machine (Copilot CLI 1.0.125, 9 entries, 8 distinct ids; `auto` appears twice): `auto`,
`claude-sonnet-5.5` (the current model, 1x), `claude-sonnet-5` (1x), `claude-opus-5.5` (15x), `claude-haiku-5.5` (1x),
`claude-haiku-4.5` (0.33x), `gpt-5.3-codex` (1x), and the local custom provider's model
`ollama-http-127.0.0.1-11434/qwen3.5:9b-q4_K_M` (0x). So the list **includes the BYOK provider's models** next to the
GitHub-hosted ones, and the ids use a dot (`claude-sonnet-5.5`), the same names `--model` accepted in L1 and L2.
`npm run ai:proof -- models --live` (the app's `listModels`) printed it in about 4.5 s of wall clock (the script start included), and the temporary
folder and the process were gone afterwards.

Decision for 006: **the Models section can read its list from Copilot itself** (source `acp`), no typed list needed. The
list is free to read and takes a few seconds, so it can be read when Setup opens or on a button, and cached. Things 006
decides: whether to hide the custom provider's models and `auto`, and how to show the cost class (`usage`). A model that
is later retired is caught at run time (`model_unavailable`, free). The signed-out shape of `session/new` could not be
observed (this account is signed in); an error response mentioning authentication is classified `copilot_not_signed_in`
and any other error `copilot_failed`.

Offline (T055 to T059), `npm run test:ai`: `models` (13 tests). The real `session/new` models part is a fixture
(`copilot-real-acp-models.json`) that parses to 8 entries in Copilot's order with the default marked; an id that could not
be given to `--model` is dropped; a stand-in ACP process covers the agent asking something of the client (answered with
"method not supported"), a catalog of the wrong shape (`invalid_output`), no answer (`timeout`, process gone), an early
exit (`copilot_failed`), an authentication error (`copilot_not_signed_in`) and a missing program
(`copilot_not_installed`); the working folder is removed every time. M2 to M4: a chosen model is passed and recorded, an
unlisted one fails fast with nothing touched, and with none there is no `--model` and the CLI's default is recorded.

### 2026-12-13, Live push (T065, T066): a real push to the draft repository

Only on the draft test repository, on the disposable branch `scratch/push-proof` (pull request #11, not review data), after
the owner agreed to each write.

- **Normal push:** `ai:proof push ... --accept-push scratch/push-proof` printed repository, branch, commit and the one
  changed file, then `pushed 5d3d803...`; the branch on GitHub read back as that commit. The owner's clone was still on
  `main` and clean.
- **Wrong confirmation:** `--accept-push main` gave `Refused: --accept-push "main" is not the PR head branch ... Nothing was
  pushed.` (exit 3); the branch did not move.
- **Moved branch:** after a commit made from another clone moved the branch (`5d3d803` to `d711ab7`), pushing the worktree
  (`a92e2ea`) gave `push_branch_moved` ("The pull request branch changed on GitHub ... The app never forces a push.",
  `changed: nothing`) and the branch stayed at `d711ab7`. git's real text on this machine:
  `! [rejected]  HEAD -> scratch/push-proof (fetch first)` followed by `error: failed to push some refs` and hints. The
  pattern for a moved branch matches it (now a test case).
- **No stored sign-in** (`-c credential.helper=`, `GIT_TERMINAL_PROMPT=0`, `--dry-run`, so nothing could be written): git
  printed `fatal: could not read Password for 'https://<account>@github.com': terminal prompts disabled` and exited 128,
  immediately, with no prompt. The credential patterns match it (now a test case).
- **Not observed:** the text GitHub returns for a protected branch or an expired token (the draft repository has no
  protection); those patterns are still checked only with hook-made text.
