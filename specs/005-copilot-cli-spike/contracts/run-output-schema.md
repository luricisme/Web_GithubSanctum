# Contract: structured run output

What a run must return and what validation accepts. Zod schemas in `src/lib/ai/output-schema.ts`;
this file is the human-readable form 007 and 008 cite. The model is asked for **one JSON object and
nothing else**; Copilot CLI has no schema flag, so this is enforced after the fact, never trusted.

## Extraction

1. From the JSONL event stream, take `data.content` of the **last `assistant.message` event whose content is not
   empty** (confirmed by live proof L1: earlier `assistant.message` events have empty content and `toolRequests`; one
   function, `extractAnswer`). Paths in an answer may use `\` on Windows; they are normalised to `/` before the checks.
2. Strip one optional Markdown code fence. Reject if anything other than whitespace remains outside
   the JSON value.
3. `JSON.parse`, then the schema for the run kind. The whole answer is rejected on any error; no
   partial acceptance.
4. Reject answers over the output cap, deeper than 20 levels, or with more than 500 findings.

## ReviewOutput (kind `review`)

```ts
{
  findings: Array<{
    path: string;                 // repo-relative, forward slashes
    line: number;                 // end line, > 0
    startLine?: number;           // <= line; a range when present
    side: "LEFT" | "RIGHT";       // GitHub's meaning
    severity: "blocker" | "major" | "minor" | "nit";
    rule: string | null;          // title of the rule it comes from, null when none applied
    explanation: string;          // 1..2000 chars
    comment: string;              // draft text, 1..4000 chars
    suggestion?: string;          // replacement lines for a GitHub suggestion block, <= 4000 chars
  }>;
  summary?: string;               // <= 2000 chars
}
```

## FixOutput (kind `fix`)

```ts
{
  proposals: Array<{
    ref: string;                  // thread or finding id the caller sent in the prompt (echoed, verified)
    explanation: string;          // one paragraph, <= 2000 chars
  } & (
    | { noChangeNeeded: false; diff: string }   // unified diff of the worktree, <= 200 KB
    | { noChangeNeeded: true;  reply: string }  // drafted reply explaining why, <= 4000 chars
  )>;
}
```

For a `fix` run the diff in the answer is **not applied by the app**: the AI edits files in the
worktree, and `git diff` of the worktree is the source of truth that 008 previews. The `diff` field
is cross-checked against it (every path in `diff` must appear in `meta.filesChanged`); a mismatch is
`invalid_output`.

## Rejection and flag rules

| Condition | Result |
|-----------|--------|
| Not valid JSON, truncated, extra text outside the object, wrong type, unknown severity or side, over a length limit | `invalid_output` with the failing path and rule (no content echoed beyond 200 chars) |
| Empty message, or no assistant message at all | `no_usable_output` |
| `path` absolute, containing `..`, a drive letter, a NUL, or resolving (after symlinks) outside the worktree | `invalid_output`, naming the finding index |
| `path` is not a file changed by the PR | finding rejected → whole answer `invalid_output` (a review comment on an untouched file cannot be posted) |
| `line` (or the range) is not on a line of the PR diff for that `side` | `invalid_output` with `anchor` as the rule, so 007 can offer "re-anchor or drop" |
| `startLine > line`, or `suggestion` on a `LEFT` side | `invalid_output` |
| `ref` not among those the caller sent | `invalid_output` |
| A `review` run whose worktree changed | `review_modified_files`, no findings returned |

Strings are plain text, never rendered as HTML by the app (004's Markdown rule applies when 007
shows them). Control characters other than newline and tab are removed (004's `stripControl`).

## Anchoring check (shared with 007)

Computed by `computeAnchors` (`src/server/ai/diff.ts`) with `git diff --unified=3 --find-renames
<baseOid>...<headOid>` in the worktree and parsed per file with 004's `parsePatch` (`parseDiffAnchors`,
`src/lib/ai/anchor.ts`). Three lines of context, not zero, because that is what GitHub shows and accepts: a comment on a
context line is valid. The result is the set of (path, side, line) that GitHub would accept for a review comment: RIGHT
uses the new file's numbers (added and context lines), LEFT the old file's (removed and context lines); a range must lie
in one hunk. A file name that git had to quote is skipped, so nothing in it can be anchored. The same function is what
007 uses again immediately before it submits (constitution XIV). `ensureWorktree` fetches `baseOid` when the clone does
not have it (the base branch may have moved on), because the three-dot diff needs it.

`startRun` does all of this itself: after a clean run it takes the answer from the events (`extractAnswer`), validates it
(`validateAnswer`: schema, path safety, the PR's files, anchors, symbolic links, `ref` and `diff` for a fix) and returns
`output` or `no_usable_output` / `invalid_output`. `refs` (the ids sent in the prompt) is an input of a fix run.
