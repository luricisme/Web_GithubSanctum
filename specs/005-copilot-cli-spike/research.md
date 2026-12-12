# Research: Copilot CLI Spike

Phase 0 for [plan.md](./plan.md). Each decision has the evidence it rests on. **Probes** were run
on 2026-12-12 on the development machine (Windows 11, Git 2.54.0.windows.1, `gh` 2.105.0, Copilot
CLI 1.0.121 through the npm `copilot`; see P7: the app itself would start 1.0.125) in throwaway repositories under the session scratch
folder, never in a work repository. Anything marked **Unproven** needs a signed-in Copilot and is a
live proof in [quickstart.md](./quickstart.md).

## Probes

| # | What | Result |
|---|------|--------|
| P1 | `copilot --help`, `help permissions`, `help environment`, `help config`, `help sandbox` | Non-interactive mode is `-p`; JSONL events with `--output-format json`; tool rules `--allow-tool` / `--deny-tool` (deny wins over everything, including allow-all); `--available-tools` / `--excluded-tools` decide what the model can *see*; `--no-ask-user`; `-C <dir>` sets the working directory; file access is limited to the working directory plus the system temp folder; `--disallow-temp-dir` drops the latter. In `-p` mode a request that would prompt is **denied**. There is **no** option for a JSON schema and **no** `models` subcommand. |
| P2 | `copilot -p "say hi" --model not-a-real-model --output-format json` | Exit code 1. JSONL stream: `session.start` (carries `selectedModel`, `copilotVersion`, `cwd`), warnings, then `session.error` with `errorType: "query"` and message `Execution failed: Model "not-a-real-model" is not available.`, then a final `{"type":"result","exitCode":1,"usage":{"premiumRequests":0,…,"codeChanges":{"linesAdded":0,"linesRemoved":0,"filesModified":[]}}}`. So an unknown model is **detectable and costs nothing**, and the `result` event reports files modified. |
| P3 | A review-style `-p` run with `--allow-tool=read --deny-tool=write --deny-tool=shell` and with or without `--model auto` | Both end with stderr `Error: No supported model available`, exit 1, a `result` event and **no** `session.error` event. The CLI log says `server policy fetch skipped: no authenticated GitHub host available`. **Conclusion: Copilot is not signed in on this machine**, and "not signed in" and "unknown model" look different (stderr text vs a `session.error` event). The user's config also has a custom provider file; `copilot` logged `Custom provider requires an explicit model`. |
| P4 | Same runs: organisation policy message | `Third-party MCP servers are disabled by your organization's Copilot policy, and so is the built-in GitHub MCP server.` Informational; the run does not need MCP. |
| P5 | Git, local bare remote as stand-in for GitHub: clone, commit, `git fetch`, `git worktree add --detach <path-outside-clone> <sha>`, `git worktree list --porcelain`, dirty own checkout, commit in worktree, `git push origin HEAD:feat`, remove worktree | The detached worktree is created outside the clone; `--porcelain` shows `detached`; the clone's own `a.txt` modification was still present and the clone stayed on `feat` after create, commit and removal; `HEAD:feat` pushed the worktree commit. Git warned about LF to CRLF conversion on Windows. **The "branch moved" rejection was not exercised correctly** (the second clone had no checkout because the bare repository's HEAD named a missing branch), so it stays a proof to run (quickstart W6). |
| P7 | `where copilot`, then `execFile("copilot", ["--version"], { shell: false })` from Node | `PATH` holds the npm wrapper (`...\npm\copilot`, `copilot.cmd`, `copilot.ps1`) **first** and VS Code's `copilot-shim\copilot.exe` second. Without a shell, Windows only runs `.exe` files, so the app's spawn (and the existing `checkCopilot` of 003) starts the **VS Code shim, version 1.0.125**, while probes P2 and P3 ran the npm wrapper, **1.0.121**. A machine with only the npm install has no `copilot.exe`, so a no-shell spawn fails. Node also refuses to run a `.cmd` with `shell: false`. **Conclusion: resolve one absolute executable, record its path and version, and re-run the key probes with exactly that executable (L0).** |
| P8 | Copilot's log after `copilot login` (live proof L0) | `Custom provider requires an explicit model`: `~/.copilot/providers.json` declares a local Ollama provider, so a run with no `--model` fails with `No supported model available`. `--model claude-sonnet-5.5` runs; `claude-sonnet-5-5` and `gpt-5.6-sol` give `Model "x" is not available` (free). See evidence L0 to L2. |
| P9 | `-p` with the material on standard input; `-p` with a prompt containing a newline through the VS Code shim; `--attachment` with a text file | stdin is not given to the model; the shim forwards to `copilot.cmd` and refuses a newline (`UnsupportedWindowsCommandValue`); `--attachment` refuses text. A prompt file read with `view` through `--add-dir` works. |
| P6 | Existing code: `exec.ts` (`childEnv`, `processRunner`), `copilot.ts` (version and login from config, no AI session), `repos-folder.ts` (scans for clones by origin) | `processRunner` uses `execFile` with a 1 MB buffer, 4 KB truncation and a kill on timeout that does not kill grandchildren: right for quick checks, **wrong for an AI run** (R5). `childEnv` already removes `GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_ENTERPRISE_TOKEN` and sets `GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`. |

## Decisions

### R1. Where the code lives and how it is kept off the UI
**Decision**: `src/server/ai/` (server only) plus `src/lib/ai/` (pure). A test fails when any file
under `src/app` or `src/components` imports `@/server/ai`; `check:bundle` already fails when a
server module reaches a client file.
**Rationale**: FR-032 says the spike adds no entry point. Making that a failing test means 006-008
must consciously add the first route.
**Alternatives**: a `scripts/`-only implementation (rejected: 006-008 would rewrite it); an API
route guarded by a dev flag (rejected: it is exactly the reachable write FR-032 forbids).

### R2. Worktree location, naming and the PR ref
**Decision**: `<repos folder>/.sanctum-worktrees/<repo>-<number>-<h6>` where `h6` is six hex
characters of a hash of `owner/repo`, so two owners' same-named repositories never collide and the
path stays short (Windows). Created from the matched clone with
`git -c core.longpaths=true worktree add --detach <path> <sha>`. The head commit is brought in with
`git fetch origin +refs/pull/<n>/head:refs/sanctum/pr/<n>`; the refspec target lives outside
`refs/heads` and `refs/remotes`, so no branch the user sees changes. The clone lookup skips names
starting with `.sanctum-`.
**Rationale**: Chosen in the spec clarification (dedicated subfolder of the repos folder). Fetching
the pull ref works for fork PRs and for PRs whose branch is deleted, which fetching a branch name
does not. Registration in the clone's `.git/worktrees` and the `refs/sanctum` namespace are the only
changes inside the user's clone; its branches, index, HEAD and files are untouched (proven by the
dirty-checkout probe P5 and by test W5).
**Alternatives**: worktree under app data (rejected in clarification); `git fetch origin <branch>`
(rejected: moves `origin/<branch>`, visible to the user); `git clone` per PR (rejected: slow, large).

### R3. How Copilot CLI is started, and why nothing is trusted
**Decision**: the run is
`copilot -p <prompt> --output-format json --no-ask-user --no-auto-update --disable-client-telemetry
--disable-builtin-mcps --no-custom-instructions --disallow-temp-dir [--model <m>]` plus the
per-kind tool flags below, spawned with `cwd` = the worktree. Never `--yolo`, `--allow-all`,
`--allow-all-tools`, `--allow-all-paths`, `--trust-folder`, and never `COPILOT_ALLOW_ALL`. The
prompt is **not an argument and not standard input** (live proof L2, P9: stdin is not given to the model, and a
batch hop reinterprets arguments): it is written to a file in a per-run folder, that folder is the only
`--add-dir`, and `-p` is a fixed instruction to read the file with the `view` tool.
Per-kind tools (initial, to be tightened by the live proof):
- *review*: `--available-tools` read, search and list tools only; `--allow-tool=read`;
  `--deny-tool=write --deny-tool=shell --deny-tool=url`.
- *fix*: as review plus `--allow-tool=write` limited to the worktree by working directory; shell and
  URL still denied.
- *quick check / anything running project code*: not available in this feature (008).
**Rationale**: P1 shows an untrusted folder skips workspace MCP servers and repository hooks in
`-p`, and that `--trust-folder` or `COPILOT_ALLOW_ALL=true` would load the folder's hooks (which run
shell commands), MCP servers and skills. The worktree is the PR author's content, so repository
instructions, hooks and skills are as untrusted as the PR title. `--no-custom-instructions` stops
`AGENTS.md` and similar files from steering the model. Path access defaults to the working directory
plus temp; `--disallow-temp-dir` removes the one place outside it. Deny rules win even over allow
rules (P1), so a denial cannot be undone by a later flag.
**Proven in live proof L2**: `--available-tools=view,grep,glob` is accepted; a read-only review runs with the
folder untrusted and shell, write and URL denied; an outside read ends as `error.code: "denied"`. Not confirmed:
the editing tool names for a fix run (feature 008).
**Alternatives**: `--allow-all` with a sandbox (rejected: `help sandbox` says it is off by default
and is a policy layer, not the boundary XII asks for); `COPILOT_ALLOW_PROCESS_SPAWN=0` for review
runs (kept as an extra belt if L2 shows git history is not needed; it also stops Copilot's own git).

### R4. Credentials: nothing from the app reaches the child
**Decision**: extend `childEnv` with `COPILOT_GITHUB_TOKEN` (the third token variable Copilot reads),
keep the current three, and add `COPILOT_PROVIDER_API_KEY`, `COPILOT_PROVIDER_BEARER_TOKEN` to the
strip list so a developer's BYOK key in the app's own environment is not inherited. A test asserts
the child environment of every spawn contains none of them and that no argument matches a token
pattern.
**Rationale**: P1: "`COPILOT_GITHUB_TOKEN`, `GH_TOKEN`, `GITHUB_TOKEN`: an authentication token that
takes precedence over previously stored credentials." The app loads its classic PAT into
`process.env`, so without stripping, Copilot would silently run as the app's token, breaking
constitution XIII and the `repo`/`read:org` scope limit.
**Finding for the decision record**: Copilot and `gh` also persist session history (prompts and
file contents) under `~/.copilot/session-state` on the user's machine. That is the CLI's own
behaviour and stays local, but the record states it, because the prompt contains PR text.

### R0. Which `copilot` is started
**Decision**: `resolveExecutable(name)` in `src/server/ai/process-tree.ts` scans `PATH` the way `CreateProcess` does without a shell (only `.exe` and `.com`; on POSIX the executable bit) and returns an absolute path, or `{ wrapperOnly: path }` when only `.cmd`/`.ps1`/extensionless files exist. Every spawn (`startRun`, `listModels`, `checkCopilot`) uses that absolute path; its version is read from that same path and recorded in every result (FR-028). A wrapper-only machine gets `copilot_not_installed` with the wrapper message, not a silent shell fallback (a shell would break the argument-array rule, Principle XII). The test stand-in is started as `process.execPath` plus its script path, never as a `.cmd`, and is injected through an optional `copilotCommand` parameter (no environment variable or setting), so no configuration can redirect the app to another program. `git` and `taskkill` are resolved or addressed by absolute path the same way.
**Rationale**: P7. Without this the proof evidence and the app could be about different programs.
**Alternatives**: `shell: true` for `.cmd` (rejected: violates XII); parsing the npm wrapper to find `node` and the package entry (rejected for the spike; revisit in 006 if wrapper-only machines matter).

### R5. Time limit, idle limit, output cap and cancel
**Decision**: a dedicated runner `copilot-run.ts` using `spawn` (not `execFile`), reading stdout as
a stream line by line. Limits (initial values, confirmed in the live proof and fixed in the
record): default 10 min, maximum 20 min that a caller cannot raise; idle limit 120 s with no output;
output cap 8 MiB; model-list and version calls 30 s. When any limit or `cancel()` fires: close
stdin, `taskkill /PID <pid> /T /F` (argument array) on Windows, `process.kill(-pid)` on POSIX where
the child is started detached; then wait for exit up to 5 s, record the reason and files changed.
**Rationale**: P6: `execFile`'s timeout kills only the direct child, and Copilot spawns its own
children (shell, git, language servers); a surviving child would keep writing into the worktree.
`taskkill /T` kills the tree. Streaming keeps memory bounded and gives the idle signal.
**Alternatives**: `AbortController` on `execFile` (same single-process kill); a job-object native
addon (rejected: a dependency for a spike; revisit if `taskkill /T` leaves strays in test W-run-6).

### R6. Structured output and validation
**Decision**: no schema flag exists (P1), so the contract is: the prompt asks for **one JSON object
and nothing else**, and `answer.ts` takes the last assistant message from the JSONL stream, strips
one optional code fence, parses, and validates with Zod ([run-output-schema.md](./contracts/run-output-schema.md)).
Anything else is `invalid_output` or `no_usable_output`. Anchoring: each finding's `path` is
resolved against the worktree (symlinks resolved, must stay inside) and its line must fall on a line
of the PR diff, computed locally by `git diff <base>...<head>` and read with 004's `parsePatch`.
The extraction of "the last assistant message" is one function over the event list.
**Rationale**: P2 shows the stream is typed events (`type` plus `data`), and the `result` event
carries `exitCode` and `usage.codeChanges.filesModified`, which gives FR-014 (files changed) and the
review-run-modified-files check for free, cross-checked with `git status` in the worktree.
**Unproven**: the event type name and field that carry the final assistant text (only
`session.start`, `session.error`, `assistant.idle` and `result` were observed without a signed-in
account). The fake `copilot` follows the documented shape; live proof L1 records the real event and
the test fixture is regenerated from it.
**Alternatives**: scraping `--silent` text (kept as the fallback if the JSONL answer event is not
stable); `--share` markdown (rejected: writes a file outside the contract).

### R7. Listing models
**Decision**: try the Agent Client Protocol (`copilot --acp`, JSON-RPC over stdio: initialize, then
a new session, whose result carries the model catalog the CLI logs as "SDK session model catalog")
within the 30 s limit; if it cannot be made to return a list, the fallback for 006 is a typed list
the user maintains, with validity checked by P2's free `Model "x" is not available` probe (no credits
are used when the model is unknown; a valid model costs one request, so validity is checked lazily at
run time, not by probing).
**Rationale**: P1: no `models` subcommand and `/model` is interactive. The log line shows a catalog
exists inside the runtime.
**Not a code run (finding for XII)**: the model list needs a session but not a repository, so `copilot --acp` runs with the working directory set to an **empty directory created under the OS temp folder for that one call and removed afterwards**, with the same safety flags as a run (`--no-custom-instructions`, `--disable-builtin-mcps`, `--no-auto-update`, `--disable-client-telemetry`, `--disallow-temp-dir` is not used here because the cwd is itself in temp; all tools denied), a 30 s limit and `killTree`. No repository content is sent. Constitution XII literally says Copilot CLI's working directory is a per-PR worktree, so this is recorded as a justified deviation (plan.md, Complexity Tracking) and as a finding for amendment (T068).
**Proven in live proof L3**: `initialize` then `session/new` returns `models.availableModels` and `currentModelId` with no
prompt and no billing (evidence.md). The text below is the original plan, kept for the alternatives; the record says
which path 006 takes. If neither works the finding is "the model list cannot be read non-interactively"
and product.md 6.4 "Models" needs an amendment (FR-031).

### R8. What runs where (CI vs developer)
**Decision**: the `ai` Vitest project is offline: real `git` against temp repositories and a local
bare repository; a fake `copilot` (`tests/support/fake-copilot.mjs`) that can answer, deny, hang,
ignore stdin, spawn a grandchild that outlives it, print a huge line, fail with each documented
stderr, and report a version. It runs on `ubuntu-latest` and on `windows-latest`. The proof script
(`npm run ai:proof`) wraps the same modules for the live steps (needs `copilot login`, the draft
test repository of `docs/test-repository.md` and an explicit `--accept-push`).
**Rationale**: spec FR-029 separates proofs that need real sign-in or a real push from CI. Putting
the process-tree kill and path tests on a Windows runner proves the Windows claims without a person.

### R9. Push
**Decision**: `git -C <worktree> push -- origin HEAD:refs/heads/<branch>`. Before any git command:
refuse when the PR's head repository differs from its base repository (fork, D6), when the branch is
empty, starts with `-`, fails `git check-ref-format --branch`, equals the PR's base branch, or when
the caller passed a force-like option (the function has no such parameter, and a test asserts that
no argument starting with `--force`, `-f`, `+` or `--delete` can be built). The remote must also be
the clone's `origin`, whose URL must match the PR's head repository by R-URL normalisation.
Classification from git's stderr: `[rejected]` with `fetch first` or `non-fast-forward` →
`push_branch_moved`; `Authentication failed`, `could not read Username`, `Permission denied`,
`terminal prompts disabled` → `push_credentials`; `protected branch` or `hook declined` →
`push_rejected`. A rejected push is never retried.
**Rationale**: a plain push already refuses a non-fast-forward, so "rejected if the branch moved"
needs no `--force-with-lease`; omitting every force variant is the simpler guarantee. `--` makes a
branch name beginning with `-` data (the validation above already refuses it, belt and braces).
**Unproven**: the real rejection text on this machine (P5 did not exercise it). Quickstart W6.

### R10. Concurrency, leftovers and cleanup
**Decision**: one run per PR through an in-process map and a `run.lock` file (created with `wx`,
containing pid and start time, treated as stale when the pid is gone). A second request fails with
`run_in_progress` immediately and says how to cancel (spec clarification). `listLeftovers()` compares
the folders under `.sanctum-worktrees` with `git worktree list --porcelain` from each clone and
returns orphans (folder without registration, registration without folder, or a lock whose pid is
gone); `discard` refuses any path not under `.sanctum-worktrees` and not matching the naming rule.
Dirty detection is `git status --porcelain=v1 -z` in the worktree (including untracked files).
**Rationale**: spec FR-005, FR-015 and the clarifications. Dirty-or-not is also how a review run
that modified files is detected, in addition to the `result` event's `filesModified`.

### Windows notes recorded for the decision record
Long paths: every git call gets `-c core.longpaths=true`, and worktree folder names are short (R2).
Line endings: the worktree is created with the clone's `core.autocrlf`; "phantom changes" are
avoided by comparing `git status` before and after a run rather than file contents, and a run that
produces only line-ending differences is reported as such. Locked files: `discard` retries removal
for up to 5 s, then reports `worktree_locked` as part of `internal` with the path left in place.
Credential dialogs: `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never` are already in `childEnv`.

## Baseline

2026-12-12, branch `005-copilot-cli-spike` at `357bcfd`, Windows 11, Node 24.18 (`.nvmrc` says 22 and `engines` says `>=22 <23`; the machine runs 24, CI runs 22): `npm run typecheck` and `npm run lint` are clean; `npm run test:unit` gives 532 passed and 1 failed. The failure, `tests/unit/repos-folder.test.ts > findClones > scans at most 500 directories`, is a 5 s timeout under the full parallel run on this machine; run alone the file passes 11 of 11 in 2.5 s. It exists before any change of this feature (T020 touches that module, so it is re-run alone there).
