# Implementation Plan: Copilot CLI Spike

**Branch**: `005-copilot-cli-spike` | **Date**: 2026-12-12 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-copilot-cli-spike/spec.md`

## Summary

Prove, on this Windows machine, that the app can put a PR's code in an isolated worktree, run
Copilot CLI in it without a person present, get validated structured output back, and push a fix
to the PR branch, and write down the contract that 006, 007 and 008 build on. The deliverable is
evidence plus [decision-record.md](./decision-record.md) (written during implementation from the
drafts in [contracts/](./contracts/)); the code is a first, small draft of the server modules those
features reuse. **No page, route or action is added** (FR-032).

Probes run against the installed Copilot CLI (1.0.121 through the npm wrapper; the app itself would start the VS Code shim, 1.0.125, so one absolute executable is resolved and recorded, R0) and Git 2.54 before planning
([research.md](./research.md)) shaped seven decisions:

1. **One server-only module folder, `src/server/ai/`, with pure logic in `src/lib/ai/`.** Worktree,
   run, push and failure taxonomy are separate files; nothing outside tests and the proof script
   imports them, and a unit test fails if anything under `src/app` does (R1).
2. **Worktrees live in `<repos folder>/.sanctum-worktrees/`**, one short-named folder per PR, made
   from the matching clone with `git worktree add --detach`. The PR head is fetched into a private
   ref namespace (`refs/sanctum/pr/<n>`), so no user branch, index or working file is touched (R2).
3. **A run is `copilot -p` with `--output-format json`, an allowlist, and nothing else turned on.**
   Never `--yolo`/`--allow-all`, never `--trust-folder`, never `COPILOT_ALLOW_ALL`: the worktree is
   untrusted PR content, and trusting it would load its hooks, MCP servers and skills (R3).
4. **The child's environment is scrubbed of every token variable**, now including
   `COPILOT_GITHUB_TOKEN`, because Copilot gives an environment token precedence over its own
   sign-in (R4).
5. **Stopping is process-tree based**: a time limit, an idle limit, an output cap and cancel all end
   in `taskkill /T /F` on Windows (R5).
6. **Structured output is "the last assistant message is one JSON object", validated by Zod**, with
   anchoring checked against the PR diff using 004's patch parser. Which JSONL event carries the
   final message is isolated in one function, because it could not be observed without a signed-in
   run (R6).
7. **Model listing is tried through the Agent Client Protocol (`copilot --acp`)** first; if that
   cannot return the catalog, 006 gets a typed-in model list. The spike records which (R7).

**What could not be proven yet.** Copilot CLI on this machine is not authenticated
("no authenticated GitHub host available", and any run ends with `No supported model available`).
So the live proofs (a real model answer, the model list, tool denial as seen by the model) are
written and ready but need `copilot login` first (quickstart step L0). The offline proofs, with a
stand-in `copilot`, cover everything else and run in CI (R8).

## Technical Context

**Language/Version**: TypeScript (strict), Node 22 LTS (`.nvmrc`; the dev machine runs 24, the
modules use only APIs present in both).

**Primary Dependencies**: Node built-ins only (`node:child_process`, `node:fs/promises`, `node:path`,
`node:crypto`), the system `git` and the `copilot` executable, Zod 4 (already installed). **No new
dependency.** Reused from 001-004: `childEnv` and `redact` (exec.ts, log.ts), `originFromGitConfig`
and `probeFolder` (repos-folder scan), `parsePatch` (diff parser), the settings store (the app reads the repos folder from it; the proof script takes `--repos-folder <path>` and only `doctor` may read that one field, so the proofs do not depend on the database being up).

**Storage**: None. Worktree state is the folder and git's own registration; a per-PR lock is a file
beside the worktree. No migration, no table, no credential stored.

**Testing**: Vitest. A new project `ai` (no database) with real git against temp repositories and a
local bare repository standing in for GitHub, and a stand-in `copilot` (a small Node script that
speaks the JSONL shape). The offline set runs in CI on Linux and on `windows-latest`. Live proofs
(`npm run ai:proof`) are developer-run and never in CI ([contracts/proof-commands.md](./contracts/proof-commands.md)).

**Target Platform**: Windows 11 first (the proof target); Linux in CI for the portable subset.

**Project Type**: web-application (single Next.js project); this feature adds server modules and
one developer script, no UI.

**Performance Goals**: worktree ready < 60 s with a clone present and < 10 s when reused; a stopped
run leaves no process within 10 s (spec SC-002, SC-004). No web performance budget applies (no page).

**Constraints**: argument arrays only, never a shell (`shell: false`); no token in any argument,
environment, log or result; every user checkout byte-for-byte unchanged; `git` never prompts
(`GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never` from `childEnv`); never force.

**Scale/Scope**: one user, a handful of concurrent PRs; ~10 server files (~1,000 lines), ~35 tests,
one proof script, one decision record.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design: unchanged.*

Source: `.specify/memory/constitution.md` v1.3.0.

- [x] **I. Spec first**: spec.md (with a clarification session) and this plan exist before code.
- [x] **II. Single UI foundation**: N/A, no UI is added; no UI or styling library is introduced.
- [x] **III. Tokens**: N/A, no styling; `tokens.css` and `design.md` untouched.
- [x] **IV. Hallmark gate**: N/A, no new page. Existing gates still run in CI unchanged.
- [x] **V. Hairline**: N/A, no figure.
- [x] **VI. Accessibility**: N/A, no UI. (Failure messages are plain text that 006-008 will render.)
- [x] **VII. Responsive & performance**: N/A for pages; the only budgets are the run and worktree
  timings above. No client bundle change: `check:bundle` must still pass, which also proves
  `src/server/ai` is not reachable from client code.
- [x] **VIII. Quality & testing**: TS strict, lint and format in CI; every user story has
  offline tests (worktree, run, output, models, push) plus the live proofs; the stories' scenarios
  map to tests in [quickstart.md](./quickstart.md). No Playwright test: there is no UI.
- [x] **IX. Agents & tooling**: `.mcp.json` / `.vscode/mcp.json` unchanged; no secret committed
  (fixtures contain none, and a test scans every result for token patterns); no MCP is needed
  because no component is built; tools used: git, Copilot CLI, Vitest, tsx.
- [x] **X. Spec Kit integration**: spec.md has Experience & Feel and Safety & Permissions; "UI Plan"
  is N/A below; tasks.md will end with the quality-gate tasks that apply (typecheck, lint, format,
  bundle check, offline suite on both OSes; no Hallmark/axe/visual tasks because there is no page).
- [x] **XI. Human in the loop**: the only real write is the push proof, behind an explicit
  `--accept-push <branch>` argument after the script prints repository, branch, commit and files;
  nothing the AI produces is applied or sent automatically; the record lists the audit-log fields
  009 will store (FR-030). No GitHub API write exists.
- [x] **XII. Safe AI & git execution** (one justified deviation, see Complexity Tracking: the model list is not a code run): this feature *is* the proof of XII. Allowlist, timeout,
  detached per-PR worktree from the repos-folder clone, argument arrays, untrusted-input fixtures,
  push `HEAD:<branch>` to the PR head branch only and never force, schema-validated output. One
  extension beyond the text of XII is recorded as a finding for amendment: the worktree is also
  untrusted for *Copilot's own configuration* (repository instructions, hooks, MCP, skills), so it
  is never trusted (R3, decision record).
- [x] **XIII. Local-first data & credentials**: no token reaches any command or log; the app token is
  stripped from the child environment (and `COPILOT_GITHUB_TOKEN` is added to the strip list);
  git and Copilot use their own sign-ins; no database change.
- [x] **XIV. GitHub integration contracts**: N/A to the integration module: the spike makes no
  GitHub API call. Its PR input type is built from fields 004's GitHub module already returns, and
  anchoring validation reuses 004's diff parser, ready for 007's "validate line against diff".
- [x] **XV. Test data isolation**: every live proof runs only against the draft test repository named in
  `docs/test-repository.md` (`luongnguyentrinh-kms/TestPR`), enforced by `assertDraftRepository` in the
  proof script before any git or Copilot command (FR-033); offline proofs use fixtures and local
  temporary repositories; no real data reached through the developer's token is read, logged or
  stored, and the evidence files hold only draft-repository names.

Post-implementation: confirmed on 2026-12-13 (XII, XIII, XV and FR-032 re-checked against the final code; see evidence.md, "Polish").

## UI Plan

N/A. This feature adds no component, page or style. Tools: git, Copilot CLI, Vitest, `tsx`.

## Project Structure

### Documentation (this feature)

```text
specs/005-copilot-cli-spike/
├── plan.md                    # This file
├── research.md                # Phase 0: probes and decisions R1-R10
├── data-model.md              # Phase 1: entities, states, result shapes
├── quickstart.md              # Phase 1: offline and live proofs, expected outcomes
├── contracts/
│   ├── ai-module.md           # operations, inputs and outputs of src/server/ai
│   ├── run-output-schema.md   # findings / proposals schemas and rejection rules
│   ├── failure-taxonomy.md    # closed set of failure reasons and their messages
│   └── proof-commands.md      # the developer-run proof script and CI job
├── decision-record.md         # Deliverable, written during implementation (FR-030)
└── tasks.md                   # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── lib/ai/                          # pure, no I/O, importable anywhere in tests
│   ├── remote-url.ts                # normalise https/ssh/.git/case so two spellings match
│   ├── failures.ts                  # AiFailureReason, messages, AiFailure
│   ├── output-schema.ts             # Zod: review findings, fix proposals, anchoring check
│   ├── draft-repo.ts                # read docs/test-repository.md; refuse any other repository (FR-033)
│   └── limits.ts                    # default/max time, idle, output cap, per-kind allowlists
└── server/ai/                       # server only, never imported from src/app
    ├── process-tree.ts              # killTree, spawnSafe, resolveExecutable (one absolute `copilot`, R0)
    ├── git.ts                       # git runner: argument arrays, timeout, cleaned env
    ├── repo-lookup.ts               # find / clone the repository in the repos folder
    ├── worktree.ts                  # ensure, reuse, refuse-dirty, discard, list leftovers
    ├── run-lock.ts                  # one run per PR (in process + lock file)
    ├── copilot-run.ts               # spawn, limits, cancel, tree kill, JSONL, classify
    ├── copilot-check.ts             # checkCopilot: resolved path, version, sign-in; 003's check is left unchanged
    ├── copilot-models.ts            # model list through ACP, with the typed-list fallback
    ├── draft-guard.ts               # assertDraftWorktree: a worktree's clone must be the draft test repository
    ├── answer.ts                    # extract the final message, parse, validate
    └── push.ts                      # refusals, `git push origin HEAD:refs/heads/<branch>`
scripts/
└── ai-proof.ts                      # developer-run proofs (live ones need --live)
tests/
├── ai/                              # new Vitest project "ai": offline, real git, no database
│   ├── worktree.test.ts  repo-lookup.test.ts  remote-url.test.ts
│   ├── run.test.ts  limits.test.ts  hostile-input.test.ts
│   ├── output-schema.test.ts  models.test.ts  push.test.ts  draft-repo.test.ts
│   └── no-ui-entry.test.ts          # fails if src/app imports src/server/ai (FR-032)
└── support/
    ├── fake-copilot.mjs             # stand-in `copilot`: scripted JSONL, hang, die, slow, big
    └── git-fixtures.ts              # temp clone + bare "origin" + second clone helpers
```

**Structure Decision**: single project as in 001-004. `src/lib/ai` holds everything that can be
tested without a process; `src/server/ai` holds everything that spawns one. The new Vitest project
keeps real-git tests apart from the database integration project, which needs PostgreSQL. A fake
`copilot` makes the run logic testable offline, so only the model's actual behaviour needs a
signed-in machine.

## Complexity Tracking

One deviation from the literal text of Principle XII, justified below, and two deliberate additions, all small:

| Addition | Why needed | Simpler alternative rejected because |
|----------|------------|--------------------------------------|
| Model listing runs `copilot --acp` with an empty temporary directory as its working directory, not a per-PR worktree (XII says the working directory is confined to a worktree) | Copilot CLI has no `models` command, so the list needs a session, but a session over a repository would need a PR, a clone and a worktree just to read a list | A worktree for a model list. Mitigations: no repository content exists in the directory, all tools denied, the same safety flags as a run, a 30 s limit and tree kill; recorded as a finding to amend XII (T068) |
| A new Vitest project `ai` and a `windows-latest` CI job | The point of the spike is Windows behaviour (path length, locked files, process-tree kill) and real git; the database project cannot host it | Running these in the `unit` project would pull git and process spawning into fast tests, and Linux-only CI would not prove Windows |
| A lock file beside each worktree, not only an in-memory lock | The proof script and the dev server are separate processes that may target the same PR | An in-memory lock would let the two collide (FR-015) |
