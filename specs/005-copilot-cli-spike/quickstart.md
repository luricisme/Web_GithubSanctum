# Quickstart: validating the Copilot CLI spike

Run order for whoever implements or repeats the spike (spec SC-009). Contracts:
[ai-module](./contracts/ai-module.md), [run-output-schema](./contracts/run-output-schema.md),
[failure-taxonomy](./contracts/failure-taxonomy.md), [proof-commands](./contracts/proof-commands.md).

## Prerequisites

- Windows 11 with Git 2.40+, `gh` signed in, Node 22 (`.nvmrc`), `npm ci` done. Copilot CLI
  installed as the standalone `copilot.exe` (the app starts the VS Code shim, 1.0.125 when this was
  last run; the npm `copilot.cmd` wrapper is not started by the app, `doctor` shows which is which).
- The **draft test repository** in [docs/test-repository.md](../../docs/test-repository.md)
  (`luongnguyentrinh-kms/TestPR`, constitution XV), with its open PRs; for the push proof also one
  disposable branch with its own PR (suggested name `scratch/push-proof`), not one of the PRs kept
  as review data. Never a work repository and never real data reached through your token.
- Offline steps need nothing else. Live steps (L*, W6-live) need **`copilot login`** and a model
  name you pass with `--model` (a config that shows a login is not proof that a model is usable:
  a custom provider in `~/.copilot/providers.json` makes Copilot ask for an explicit model). The
  names come from step L3 (`claude-sonnet-5.5`, with a dot).

## A. Offline (no sign-in, no network)

```text
npm run test:ai          # all offline proofs, real git, stand-in copilot
npm run typecheck && npm run lint && npm run format:check && npm run build && npm run check:bundle
```

Expected: `test:ai` green on Windows (236 passed, 2 skipped on the last run; the two are
POSIX-only), `typecheck`, `lint`, `build` and `check:bundle` green, and `no-ui-entry` and
`check:bundle` confirm nothing under `src/app` reaches `src/server/ai`. The `ai` CI job runs the
same on `ubuntu-latest` and `windows-latest`; it had not run on this branch when this was written.
`format:check` also reports files of other features on a Windows checkout with CRLF line endings
(167 in this working tree); the files of this feature pass `prettier --check`.

| Scenario (spec) | Test | Expected outcome |
|-----------------|------|------------------|
| Story 1.1 find by remote URL | `W1` | the clone is found by URL even when its folder has another name |
| 1.2 clone when missing | `W2` | cloned into the repos folder, progress lines reported, worktree made |
| 1.3 reuse | `W3` | same head: `reused`, no fetch into the worktree |
| 1.4 head moved, clean | `W4` | `moved`, now at the new commit |
| 1.4a head moved, dirty | `W4a` | `worktree_dirty`, worktree byte-identical, no backup created |
| 1.5 own checkout dirty on the PR branch | `W5` | after create and discard: same branch, HEAD, index and uncommitted files |
| 1.6 discard | `W6d` | folder and registration gone; a non-managed path is refused |
| 1.7 URL spellings | `W7` | https/ssh, `.git`, case all match one clone; local paths and `file://` match by normalised path (the test world's remotes) |
| Edge: leftovers, ambiguous clones, `.sanctum-` folder ignored, spaces and non-ASCII paths, long path, locked file, CRLF, timing (SC-002) | `W8..W14` | as in the spec's edge cases |
| Story 2.1 non-interactive in worktree | `R1` | the fake's recorded cwd is the worktree; stdin closed; no prompt |
| 2.2 allowlist | `R2` | arguments contain the per-kind tool flags and none of the forbidden ones |
| 2.3 hostile text | `R3` | title, comment and rule text containing `& | ; " ' $() %VAR% ` newlines and "ignore the rules" reach the child only as data; no shell is involved; arguments unchanged |
| 2.4 timeout | `R4` | stopped, `timeout`, grandchild gone within 10 s (SC-004) |
| 2.5 cancel | `R5` | stopped promptly, `cancelled` |
| 2.6 user checkouts unchanged | `R6` | every clone byte-identical before and after |
| 2.7 not installed / not signed in / unknown model / too old / signed out mid-run | `R7a..e` | each distinct reason and message; a wrapper-only `copilot.cmd` is reported, not run |
| Edge: idle, huge output, concurrent run, no token in env or args, result metadata | `R8..R12`, `secrets-scan` | `run_in_progress` for the second run of one PR; two PRs run together; every result carries head, model, CLI version and path |
| Resolved executable (FR-028) and draft-repository guard (FR-033) | `resolve-exe`, `draft-repo` | one absolute `copilot` path; any repository or worktree other than the draft test repository is refused before anything runs |
| Story 3 | `O1..O5` | good output validates; every bad sample rejected with its rule; path outside and line not in diff rejected |
| Story 4 | `M1..M4` | listed model, unknown model fails fast, no model is refused |
| Story 5 | `P1..P6` | push succeeds on a quiet branch; `push_branch_moved` when a second clone advanced the remote; base branch, force-like, option-like names and forks refused before git runs; unusual branch names handled as data |

## B. Windows-specific, offline

Covered by the same suite on `windows-latest` and by running it locally: path length (a repository
path near 240 characters), a file held open when discarding (`worktree_locked`), CRLF producing no
phantom change in `git status`, and `taskkill /T` removing a grandchild.

## C. Live (developer-run, needs `copilot login`)

```text
copilot login                                          # once, interactive, yours
npm run ai:proof -- doctor                                          # no --repos-folder needed; reads settings only if the database is up
npm run ai:proof -- worktree --repos-folder <path> --pr luongnguyentrinh-kms/TestPR#<n> --head <sha> --clone-url <url>   # add --base <sha> --head-ref <branch> if known; the folder must exist
npm run ai:proof -- run --live --repos-folder <path> --kind review --worktree <path> --model <id>   # L1: real answer, real event shape
npm run ai:proof -- hostile --live --repos-folder <path> --worktree <path> --model <id>   # L2: denials as the model sees them
npm run ai:proof -- models --live                                     # L3: ACP model list, or the fallback
npm run ai:proof -- push --repos-folder <path> --pr luongnguyentrinh-kms/TestPR#<n> --head <sha> --head-ref <branch> --clone-url <url> --worktree <path> --accept-push <branch>   # W6-live / P1: the only real write (commit in the worktree first)
npm run ai:proof -- discard --repos-folder <path> --path <worktree>   # clean up; then `leftovers --repos-folder <path>` should print "no leftovers"
```

| Step | Decides | Written into the decision record |
|------|---------|----------------------------------|
| L0 `doctor` | prerequisites; which `copilot` the app starts | resolved absolute path and version proven against (research P7: the npm wrapper and the VS Code shim differ), signed-in account class (not the name) |
| L1 | event that carries the final answer; whether the model returns one JSON object when asked | the extraction rule; the test fixture is regenerated from the real stream |
| L2 | accepted `--available-tools` names; whether read-only review works with shell denied and without trusting the folder; that an outside read and an unlisted write are denied | final allowlists per kind |
| L3 | whether `listModels` works through ACP | which path 006 takes (ACP or typed list) |
| Push | real rejection text for a moved branch on this machine (research P5 gap), credentials failure, normal success | final classification patterns |

If a live step contradicts the draft contract, change the contract and the decision record, not
the evidence, and list the deviation under "Findings" (FR-031).

## D. Decision record checklist (story 6)

`decision-record.md` is complete when it states, each with a link to its evidence: module shape,
output schemas, time/idle/output limits, allowlists per kind, the failure taxonomy and final
messages, worktree naming/location/reuse/discard/leftovers, cancel behaviour, audit fields, CLI
version proven, how a version mismatch is detected, the proposed amendments (below), and what was
not proven and why.

Amendments that were expected (FR-031). All were decided on 2026-12-13; the outcome of each is in
`decision-record.md`, "Findings":

1. Constitution XII / product 6.1.1: the worktree is **untrusted for Copilot's own configuration**
   (repository instructions, hooks, MCP, skills): never `--trust-folder`, never allow-all.
2. Constitution XIII: the child environment must be scrubbed of `COPILOT_GITHUB_TOKEN` and BYOK
   variables as well as the GitHub token variables.
3. Product 6.4 "Models": depends on L3; if the list cannot be read non-interactively, the section
   becomes a typed list with run-time validation.
4. Product 6.1.1: the clone gains a `refs/sanctum/pr/<n>` ref and a worktree registration; state it,
   because "my clone is never modified" is otherwise slightly too strong.
5. Constitution XII: Copilot CLI's working directory is a per-PR worktree, but the model list
   (`copilot --acp`) is not a code run and uses an empty temporary directory; state the exception.
6. Constitution XII/XIII (and 003's connection check): the app must start one resolved absolute
   `copilot` executable and record its path and version; a wrapper-only install (`copilot.cmd`) is
   reported, never run through a shell. 003's Setup, Connections check still starts a bare
   `copilot` and is left unchanged here: a follow-up for 006 or a patch to 003.
