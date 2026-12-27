# Quickstart: validating the Resolve Comments Flow

Every step 1 to 6 runs offline: fixtures, local temporary repositories, a local bare origin and the fake Copilot.
No real GitHub, Copilot or push (Principle XV). Section 7 is the one live check and is **only** run by the user,
on `luongnguyentrinh-kms/TestPR`.

## Prerequisites

```text
npm ci
npm run db:up          # Podman Postgres, needed for integration and e2e
npm run db:migrate     # applies 0006_resolve_flow
```

## 1. Pure code and contracts (offline)

```text
npm run test:unit      # tests/unit/resolve/**, tests/contract/github/thread-writes.test.ts
```

Expect: edits and diff helpers, command parser refuses `a && b`, `a | b`, `npm.cmd`, commit message and reply
drafting (no trailer), state machine, prompt keeps hostile comment text inside the data block, mutation
requests carry variables only and treat an empty response after sending as `outcome_unknown`.

## 2. Real git against a bare origin (`ai` project)

```text
npm run test:ai        # tests/ai/resolve-*.test.ts
```

Expect (User Stories 1, 2, 4, 6): a fake Copilot answer becomes proposals with git-made diffs; the worktree is
clean after the run; apply and **Back to proposals** round-trip; conflicting proposals name the second one;
commit makes one commit with the clone's identity and no trailer, `--no-verify` is proven by a failing
pre-commit hook that does not run; push reaches the bare origin on the head branch only; a moved branch gives
`push_branch_moved` and keeps the commit; a fork target is refused before anything runs; quick check passes,
fails and times out against `node` scripts; manual edit appears as `hand`.

## 3. Database (integration)

```text
npm run test:integration   # tests/integration/resolve-*.test.ts
```

Expect: run lock per PR, proposal state transitions, reply ledger never sends twice (including a crash between
`sending` and the call), lifecycle cleanup on a closed PR, activity kinds accepted by the CHECK, migration up.

## 4. End to end on the fixture stack

```text
npm run build
npm run test:e2e -- resolve
```

Story 1: select two threads and a general comment, **Resolve with AI**, proposals appear in the boxes,
approve/reject/edit/regenerate each change one box, reload keeps them, no write request in the fixture log.
Story 2: apply, combined diff, cancel keeps changes, confirm makes one commit (canned) with the shown message.
Story 3: reply dialog lists the final texts, a failed reply stays a draft and is retried once, no double post.
Story 4: quick check button only when configured, failing check does not block. Story 5: Fix with AI on
self-review findings. Story 6: Open in VS Code records the folder. Fork PR: buttons disabled with the reason.
Keyboard: `a`, `e`, `d`, `u`, `j`, `k` on proposals. axe has no violation.

## 5. Quality gates

```text
npm run verify         # typecheck, lint, format, tokens, contrast, hairline, unit, ai, build, bundle, e2e, perf, sloplint
npm run test:visual    # dock and proposal box baselines
```

`node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render` for the PR files page, the PR conversation
page and `/setup/repositories`: zero FAIL, REFLEX fixed or waived with a reason.

## 6. Manual walk-through on the fixture stack

`npm run stack:fixture`, open the fixture PR that I authored, and go through stories 1 to 3 by hand at 375,
768 and 1280 px, in light and dark.

## 7. Live proof on the draft test repository (user's explicit action only)

Needs the user to say go. On `luongnguyentrinh-kms/TestPR`, with a PR authored by the owner account that has
review comments from the second account:

1. **Read-only fix answer**: press Resolve with AI on one thread. Check the answer parses, the edits apply, the
   diff is right, the worktree stayed clean, and `denied` is empty or only expected.
2. **Push**: confirm the commit; check one commit on the PR branch, authored by the clone's identity, no trailer.
3. **Replies**: confirm one reply with resolve and one general-comment reply; check the thread is resolved and
   the quote comment mentions the author; check the activity entries.
4. Record the result in `specs/009-resolve-comments-flow/evidence.md` (no real names beyond the test
   repository). Until this is done, the tasks that depend on it are marked "pending live proof", as in feature 011.
