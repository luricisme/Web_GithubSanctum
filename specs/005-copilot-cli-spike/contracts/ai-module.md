# Contract: the `src/server/ai` module

The shape 006, 007 and 008 import. It is a **draft** until the live proofs confirm it; the final
version is written into [decision-record.md](../decision-record.md). Server only. Every function
returns a result value for an expected failure and throws only for a programming error. Types are
in [data-model.md](../data-model.md); reasons in [failure-taxonomy.md](./failure-taxonomy.md).

```ts
// repo-lookup.ts
findClone(reposFolder: string, target: PrTarget): Promise<Result<{ path: string } | null, AiFailure>>;   // null: no clone yet
ensureClone(reposFolder: string, target: PrTarget,
            onProgress?: (line: string) => void): Promise<Result<{ path: string; cloned: boolean }, AiFailure>>;

// worktree.ts
ensureWorktree(reposFolder: string, target: PrTarget,
               onProgress?: (line: string) => void): Promise<Result<Worktree, AiFailure>>;
isWorktreeDirty(worktree: Worktree): Promise<Result<{ dirty: boolean; files: string[] }, AiFailure>>;
discardWorktree(reposFolder: string, path: string): Promise<Result<{ removed: true }, AiFailure>>;
listLeftovers(reposFolder: string): Promise<Leftover[]>;     // read-only

// copilot-run.ts
startRun(input: {
  worktree: Worktree; kind: "review" | "fix"; prompt: string;
  model: string; limits?: Partial<Limits>;                // model is required; limits are clamped to the maximums
  onEvent?: (e: RunEvent) => void;                        // progress only, never data to trust
}): RunHandle;                                            // { cancel(): Promise<void>; done: Promise<AiRunResult> }

// copilot-models.ts
listModels(): Promise<Result<{ models: ModelInfo[]; currentModelId: string | null; source: "acp" }, AiFailure>>;   // not a code run: empty temp dir, no repository content, same safety flags (plan.md, Complexity Tracking)
// copilot-check.ts
checkCopilot(): Promise<Result<{ version: string; signedIn: boolean; path: string }, AiFailure>>;   // no AI session; `path` is the resolved absolute executable every run uses

// push.ts
pushHead(input: { worktree: Worktree; target: PrTarget }): Promise<PushAttempt>;
```

`startRun`, `listModels` and `checkCopilot` each accept an optional `copilotCommand: { file, args }` that replaces the resolved executable. It exists for tests only: no environment variable, setting or route supplies it.

## Rules every operation follows

1. **Argument arrays only.** `git` and `copilot` are started with `shell: false`. A prompt, PR
   title, comment, branch name or path is a value in an array, in a file, or on standard input.
2. **One environment.** Children get `childEnv()` (no token variable of any kind, no prompting).
3. **Confinement.** The only working directory a code run can have is a `Worktree` returned by
   `ensureWorktree` (`listModels` is not a code run: it uses an empty temporary directory, see plan.md
   Complexity Tracking); `startRun` re-checks that the path is under `<repos folder>/.sanctum-worktrees`
   and registered with its clone, and refuses otherwise.
4. **No force, ever.** `pushHead` has no option for it and builds the argument list from a fixed
   template; a unit test asserts no force-like argument can be produced.
5. **Nothing is applied for the caller.** `startRun` may leave changes in the worktree (a `fix`
   run); it never commits or pushes. A `review` run that changed a file fails (`review_modified_files`)
   and the changes are discarded with `git checkout -- . && git clean -fd` in the worktree only.
6. **Closed failures.** Every non-ok result carries a reason from the taxonomy, a human message that
   says what to do, and `changed`.
7. **A review run starts clean.** `startRun` refuses a `review` run on a worktree with uncommitted changes
   (`worktree_dirty`), because it could not undo its own changes; a `fix` run may start on one and reports only
   the files it changed itself.
8. **Stale detection.** Every `AiRunResult.meta.headOid` is the commit the run saw; the caller
   compares it with the PR's current head.

## Per-kind run settings

| | `review` | `fix` |
|---|---|---|
| Tools the model can see (`--available-tools`) | read, list, search | read, list, search, edit/write |
| `--allow-tool` | `read` | `read`, `write` |
| `--deny-tool` | `write`, `shell`, `url` | `shell`, `url` |
| Output schema | `ReviewOutput` | `FixOutput` |
| Files may change | no (fails) | yes (reported) |
| Default / max time | 10 / 20 min | 10 / 20 min |

Common flags: `-p <fixed instruction to read the prompt file>`, `--add-dir <the per-run prompt folder>` (the only
extra directory), `--output-format json`, `--no-ask-user`, `--no-auto-update`,
`--disable-client-telemetry`, `--disable-builtin-mcps`, `--no-custom-instructions`,
`--disallow-temp-dir`, `--model` (always). `commonSafetyFlags()` is the five flags from `--no-ask-user` to `--no-custom-instructions`; `listModels` uses those and omits `-p`, `--output-format` and `--disallow-temp-dir` (it runs in an empty temporary directory), so `--disallow-temp-dir` belongs to code runs only. **Never**: `--yolo`, `--allow-all*`, `--trust-folder`,
any other `--add-dir`, `--share*`, `--experimental`, `COPILOT_ALLOW_ALL`; the prompt as an argument or on standard
input (live proof L2: stdin is not read, and a batch hop reinterprets arguments).
The prompt is `<repos folder>/.sanctum-prompts/<random>/prompt.md`, removed when the run ends; an old folder is a leftover.
Tool identifiers confirmed by live proof L2: `view`, `grep`, `glob` (read). The editing tools for a fix run are not
confirmed yet (`edit` and `create` were listed as disabled in a review run; proven in 008). 006 to 008 always pass
`--model` (a machine with a custom provider fails without one; `startRun` refuses a run without one as `model_unavailable`, "no model was chosen"); names use a dot, e.g. `claude-sonnet-5.5`.
