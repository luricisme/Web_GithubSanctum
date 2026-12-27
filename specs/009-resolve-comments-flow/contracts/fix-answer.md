# Contract: the `fix` run kind (amends feature 005)

Amends `specs/005-copilot-cli-spike/decision-record.md` ("Tool allowlist per run kind", "Output schemas") for
the `fix` kind. Decision and reasons: [research.md](../research.md) R1 and R2. Where this file and the
decision record differ for `fix`, this file wins.

## Run profile

- Same flags as `review`: `--available-tools=view,grep,glob --allow-tool=read --deny-tool=write
  --deny-tool=shell --deny-tool=url`, model always passed, prompt in `<repos>/.sanctum-prompts/<hex>/prompt.md`,
  no `--yolo`, no `--allow-all*`, no `--trust-folder`, argument array, one recorded executable.
- The worktree must be clean before the run (`worktree_dirty` otherwise) and any change a run makes is reverted
  and reported as `review_modified_files` (the review reaction, reused for `fix`).
- `AiRunMeta.filesChanged` stays reported (empty for a healthy run).

## Answer schema (Zod, `src/lib/ai/output-schema.ts`, strict)

```ts
{
  proposals: Array<
    | { ref: string; explanation: string; noChangeNeeded: false; reply: string;
        edits: Array<{ path: string; find: string; replace: string } | { path: string; create: string }> }
    | { ref: string; explanation: string; noChangeNeeded: true; reply: string }
  >
}
```

Limits: at most 20 proposals; `edits` 1 to 30 per proposal; `find` 1 to 20,000 characters and not empty;
`replace` and `create` up to 100,000 characters; `explanation` up to 2,000; `reply` up to 2,000. Unknown keys
refuse the whole answer (`invalid_output`), as for review.

## Validation (`validateAnswer("fix", …)`, `src/server/ai/answer.ts`)

1. Schema, then each `ref` must be one that was sent (`refs`), each at most once; a sent ref with no proposal is
   reported as failed with reason `no_answer`, the others are kept.
2. Each `path` passes `safeRelativePath` (no absolute, drive, UNC, `..`, NUL) and resolves inside the worktree
   (`resolveInsideWorktree`, no symlink out).
3. For `{find, replace}`: the file exists at the head and `find` occurs **exactly once** in its text (line
   endings compared after normalising CRLF to LF, written back with the file's own style). Zero or several
   matches fail that proposal with `find_not_found` or `find_ambiguous`.
4. For `{create}`: the path does not exist yet; an existing path fails the proposal with `file_exists`.
5. Two edits in one proposal may not touch overlapping text of the same file (`edit_overlap`).
6. Control characters are removed from every accepted string (existing `sanitiseStrings`).

A proposal failing 3 to 5 is dropped on its own with its reason; the rest are kept. A schema or structure error
fails the whole run. An answer that keeps no proposal and has at least one failure is `nothing_usable`.

## Diff building (`src/server/resolve/diffs.ts`)

For each kept proposal, one at a time: write the edited texts into the worktree, run
`git add -N` for created files and `git diff --no-color --no-ext-diff HEAD -- <paths>`, store the output, then
restore (`git checkout -- <paths>`, delete created files). The worktree is verified clean after each proposal;
if not, the run fails with `review_modified_files` and everything is reverted.

## Taxonomy additions (`src/lib/ai/failures.ts`)

| Reason | Changed | Message |
|---|---|---|
| `commit_failed` | nothing | The commit could not be made: configure `user.name` and `user.email` for this clone, or see the git message shown. Nothing was pushed. |
| `patch_failed` | worktree | A proposal's change does not apply to the current files. Edit or reject it, or regenerate. |
| `stale_head` | nothing | The pull request changed on GitHub since this was prepared. Refresh the worktree and regenerate. |

Per-proposal reasons (`find_not_found`, `find_ambiguous`, `file_exists`, `edit_overlap`, `no_answer`) are not run
failures; they are shown on the proposal and are listed in `src/lib/resolve/schema.ts`.
