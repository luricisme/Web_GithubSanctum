# Contract: proofs and CI

How the evidence is produced. Two kinds, kept apart (spec FR-029).

## Offline proofs (CI and local)

`npm run test:ai` runs the Vitest project `ai`: real `git` against temporary repositories (a bare
repository stands in for GitHub), a stand-in `copilot`, no database, no network, no sign-in.

CI: a job `ai` on `ubuntu-latest` and on `windows-latest` (matrix), `timeout-minutes: 15`,
`npm ci` then `npm run test:ai`. No secret. The Windows run is what backs the Windows claims
(path length, locked files, process-tree kill, `HEAD:<branch>`).

`tests/support/fake-copilot.mjs` is started through the same code path as the real executable
(a configurable `copilot` command path, used only by tests) and is driven by an environment
variable naming a scenario:

| Scenario | Behaviour | Proves |
|----------|-----------|--------|
| `answer-review`, `answer-fix` | JSONL session, one assistant message with valid JSON | FR-016..018 happy path |
| `answer-fenced`, `answer-prose` | valid JSON inside a fence / surrounded by prose | extraction rules |
| `bad-json`, `truncated`, `wrong-types`, `path-outside`, `line-not-in-diff` | invalid answers | FR-019, SC-005 |
| `hang`, `slow-drip` | no output / one byte at a time | timeout and idle limits |
| `ignore-stdin-spawn-child` | spawns a grandchild that outlives it | tree kill (SC-004) |
| `signed-out-midrun` | prints some events, then `Error: No supported model available` and exits 1 | sign-in lost mid-run ends in `copilot_not_signed_in`, not a hang |
| `huge-line` | 20 MiB in one line | output cap |
| `modify-file` | writes a file in cwd | `review_modified_files`, `filesChanged` |
| `print-env-and-args` | writes its environment and arguments to a file | no token in args or env |
| `not-signed-in`, `unknown-model` | the stderr / `session.error` seen in probes P2 and P3 | classification |
| `deny-tool` | emits a denied permission event | `meta.denied` |
| `version` | prints a configurable version | `copilot_too_old` |

As implemented, the stand-in scenarios are: `answer`, `answer-fenced`, `answer-prose` (the final message is
the text of `FAKE_COPILOT_ANSWER_FILE`, so a bad answer is just bad text given to `answer`), `no-message`,
`deny-tool`, `modify-file`, `not-signed-in`, `signed-out-midrun`, `unknown-model`, `fail`, `hang`, `slow-drip`,
`huge-line`, `ignore-stdin-spawn-child`; `FAKE_COPILOT_VERSION` sets the version `--version` prints and
`FAKE_COPILOT_OUT` records the working folder, arguments, standard input and any token variable the child saw.
The helper is `tests/support/fake-session.ts` (not `fake-copilot.ts`: Vite resolves `.mjs` before `.ts`).

Test names follow the spec's scenarios: `W1..W14` (story 1), `R1..R12` (story 2), `O1..O5` (story 3),
`M1..M4` (story 4), `P1..P6` (story 5), plus `no-ui-entry` (FR-032), `secrets-scan` (SC-008),
`draft-repo` (FR-033), `resolve-exe` (FR-028) and `remote-url` (W7).
[quickstart.md](../quickstart.md) maps each to its scenario.

## Live proofs (developer-run, never in CI)

`npm run ai:proof -- <step> [options]` (`scripts/ai-proof.ts`, run with `tsx`). Steps:

| Step | Needs | What it does |
|------|-------|--------------|
| `doctor` | nothing | Prints versions, the repos folder, sign-in state (reads config only, no AI session), and the **resolved absolute path and version of the `copilot` the app would start**, next to every other `copilot` on `PATH` and their versions |
| `worktree --pr <owner/repo#n> --head <sha> --clone-url <url>` | a clone or network | `ensureWorktree`, prints path, outcome, and `git status` of the user's own clone before and after |
| `discard --path <path>` | | `discardWorktree` |
| `leftovers` | | `listLeftovers` |
| `run --live --kind review|fix --worktree <path> [--model m]` | `copilot login` | A small fixed prompt (a tiny review of the worktree), prints events, the validated result or the failure |
| `models --live` | `copilot login` | `listModels`, prints the list or the failure |
| `hostile --live` | `copilot login` | Runs the injection and outside-path prompts from `tests/ai/hostile-input.test.ts` against the real CLI and reports what was denied |
| `push --pr … --accept-push <branch>` | the draft test repository (`docs/test-repository.md`) | Prints repository, branch, commit and changed files, then pushes only if `--accept-push` equals the PR head branch |

Safety of the script: it has no default for `--accept-push`; it reads the draft test repository
from `docs/test-repository.md` and refuses, before running anything, any `--pr`, `--clone-url` or
clone whose repository is not that one, and for `--worktree` the repository of the clone that owns it (FR-033, constitution XV); the repos folder is the required argument `--repos-folder <path>` (only `doctor` may fall back to reading that single field from the settings store); it never reads or prints a token; it exits non-zero with
the failure reason on every expected failure; it writes nothing outside the repos folder and the
draft test repository.

## Evidence

Each live step appends a dated block (command, redacted output, outcome) to
`specs/005-copilot-cli-spike/evidence.md`, which the decision record links. Output passes through
`redact` first; a test runs `redact`'s patterns over every fixture and every evidence line.
