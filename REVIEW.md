# Architecture review

- **Date:** 2026-12-29
- **Reviewed at:** `main`, commit `0d9b40d` (features 001 to 012 merged)
- **Status:** fixed on 2026-12-31 on branch `013-review-fixes`
  ([spec](specs/013-review-fixes/spec.md)), 13 in part. List A of the dead code was deleted on 2026-12-29 and
  list D is corrected. List B is open.

This file is a backlog for later sessions. Line numbers match the commit above, so check that a
finding still holds before you work on it, and update its **Status** when it is fixed. The
[constitution](.specify/memory/constitution.md) stays binding: a change to UI or logic needs a
`spec.md` and `plan.md` (Principle I).

## Verdict

The foundation is sound and needs no rewrite. The weak area is **worktree ownership and run
lifecycle**: one defect destroys user edits (1), and one breaks Principle XI (2).

Keep these as they are:

- ESLint blocks server imports from client code, and a test covers the rule. There are no runtime
  import cycles between files.
- GitHub and Jira/Zephyr are each reached through one module with contract tests.
- Copilot gets read-only tools, and credentials are removed from every child process environment.
- Submitting a review checks the draft version and handles an unknown outcome from GitHub.

Not recommended: a separate backend, a message queue or another database. This is a local app for one
user, and they would only add complexity.

## Findings

Size: S = a few lines to one file, M = several files, L = refactor across modules.

Evidence: **Reproduced** = shown by running code. **Read** = concluded from the code, not run.

| #   | Priority | Finding                                                    | Size | Evidence   | Status |
| --- | -------- | ---------------------------------------------------------- | ---- | ---------- | ------ |
| 1   | P0       | An AI run deletes edits the user made while it was running | S    | Reproduced | Fixed  |
| 2   | P0       | The commit is not tied to the preview                      | S    | Read       | Fixed  |
| 3   | P0       | `ci-gate` does not require the `ai` job                    | S    | Read       | Fixed  |
| 4   | P1       | Most worktree operations do not take the lock              | M    | Read       | Fixed  |
| 5   | P1       | "One run per PR" is not atomic, and liveness is in memory  | M    | Read       | Fixed  |
| 6   | P1       | A stale build can run on a newer schema                    | S    | Read       | Fixed  |
| 7   | P1       | The database has no backup                                 | S    | Read       | Fixed  |
| 8   | P1       | No protection against framing (clickjacking)               | S    | Read       | Fixed  |
| 9   | P2       | The quick check blocks a server action for up to 5 minutes | M    | Read       | Fixed  |
| 10  | P2       | Worktrees of ended PRs are rarely removed                  | M    | Read       | Fixed  |
| 11  | P2       | Two first runs on one repository can clone it twice        | S    | Read       | Fixed  |
| 12  | P2       | `review_runs` rows are never deleted                       | S    | Read       | Fixed  |
| 13  | P3       | Review and resolve duplicate their orchestration           | L    | Read       | Part   |
| 14  | P3       | Nine of 14 server modules form one dependency cycle        | M    | Measured   | Fixed  |
| 15  | P3       | No `.gitattributes`, and the README is out of date         | S    | Reproduced | Fixed  |

## P0: fix first

### 1. An AI run deletes edits the user made while it was running

- **Where:** [src/server/ai/copilot-run.ts:342-346](src/server/ai/copilot-run.ts#L342-L346)
- **Problem:** when a run ends and the worktree has changed, the app runs `git checkout -- .` and
  `git clean -fd`. It assumes Copilot made the changes, but Copilot has no write tools. The likely
  author is the user, in a VS Code window opened earlier. The UI disables **Open in VS Code** during a
  run, but it cannot close a window that is already open.
- **Reproduced:** with the stand-in Copilot (`hang` scenario) and a temporary repository, a new file and
  an edit to a tracked file were made during the run. After a cancel, both were gone.
- **Fix:** do not undo anything. Fail the run, name the changed files and let the user decide.
- **Watch out:** existing tests expect the undo (`tests/ai/run.test.ts`, "what a run may change", and
  `tests/ai/answer-run.test.ts:169`), and so does the `review_modified_files` message in
  `src/lib/ai/failures.ts`. Leftover changes will make the next run stop with `worktree_dirty`, which
  is correct.
- **Done when:** a test edits the worktree during a run and the edits survive a cancel, a timeout and a
  normal end.

### 2. The commit is not tied to the preview

- **Where:** [src/server/resolve/commit.ts:227](src/server/resolve/commit.ts#L227),
  `prepareCommit` and `commitAndPush` in
  [src/app/pr/resolve-actions.ts](src/app/pr/resolve-actions.ts), and `commitAndPushInput` in
  [src/lib/resolve/schema.ts:94](src/lib/resolve/schema.ts#L94)
- **Problem:** confirming runs `git add -A` on whatever is in the worktree at that moment. The browser
  sends only the message. An edit saved in VS Code, or a file written by a quick check, after the dialog
  opened is pushed without being shown. This breaks Principle XI.
- **Fix:** `combinedDiff` already computes a `fingerprint`, but the action drops it. Return it with the
  preview and send it back on confirm. Inside the lock, stage first, compare the staged diff with it, and
  on a mismatch unstage and ask for a new preview. For a commit left by a failed push, compare the commit
  id instead.
- **Watch out:** the preview hashes `git diff HEAD` with intent-to-add entries. Confirm that the staged
  diff gives the same text, including for new files.
- **Done when:** a test changes the worktree between preview and confirm, and nothing is committed.

### 3. `ci-gate` does not require the `ai` job

- **Where:** [.github/workflows/ci.yml:205](.github/workflows/ci.yml#L205)
- **Problem:** branch protection requires only `CI gate`, and its `needs` list leaves out `ai`. A PR can
  merge while the push, worktree and Windows tests fail.
- **Fix:** add `ai` to `needs`, and add it to the job list in the README.
- **Done when:** a test in `tests/unit/tooling.test.ts` fails if any job is missing from the gate.

## P1: fix next

### 4. Most worktree operations do not take the lock

- **Where:** [src/server/resolve/ops-real.ts](src/server/resolve/ops-real.ts),
  [src/server/resolve/apply.ts:200](src/server/resolve/apply.ts#L200)
- **Problem:** only a Copilot run and `commitAndPush` hold the run lock. Apply, Back to proposals, diff
  edits and the quick check do not. Reading the panel also writes: `combinedDiff` runs `git add -A -N`,
  then the index is reset. From a second tab, that reset can land between the stage and the commit.
- **Fix:** put every operation that writes behind one `withWorktreeLock(path, fn)`. Give reads a temporary
  index (`GIT_INDEX_FILE`) so they never touch the real one.

### 5. "One run per PR" is not atomic, and liveness is in memory

- **Where:** [src/server/review/run.ts:363](src/server/review/run.ts#L363),
  [src/server/resolve/run.ts:186](src/server/resolve/run.ts#L186),
  [src/server/review/active-runs.ts](src/server/review/active-runs.ts)
- **Problem:** starting a run selects running rows and then inserts, so two tabs can both start one.
  Liveness is a map in one process: a dev server that shares the database with the background app marks
  the other's run as `interrupted`.
- **Fix:** add a partial unique index on `node_id where status = 'running'` to `review_runs` and
  `resolve_runs`; `fetch_runs_one_running` already uses this pattern. Store the owner's process id, and
  sweep a row only when that process is gone (`isAlive` exists in `src/server/ai/process-tree.ts`).

### 6. A stale build can run on a newer schema

- **Where:** [scripts/windows/start-background.ps1:97-101](scripts/windows/start-background.ps1#L97-L101)
- **Problem:** the sign-in script always migrates, but builds only when `.next\BUILD_ID` is missing. After
  a `git pull`, the old code runs on the new schema.
- **Fix:** record the commit id of each build. When it differs from `HEAD`, build again before migrating.

### 7. The database has no backup

- **Problem:** drafts, the activity log and rules that were never exported exist only in the Podman volume,
  and migrations run unattended at sign-in.
- **Fix:** run `pg_dump` in the container before migrating, keep the last few files outside the repository,
  and document the restore.

### 8. No protection against framing (clickjacking)

- **Where:** [next.config.ts](next.config.ts), [src/proxy.ts](src/proxy.ts)
- **Problem:** the app has no sign-in and can write to GitHub, but sends no header against framing. A
  hostile page could put it in an iframe and trick the user into clicking.
- **Fix:** send `Content-Security-Policy: frame-ancestors 'none'` on every response, with an e2e check.

## P2: plan

### 9. The quick check blocks a server action for up to 5 minutes

- **Where:** `runQuickCheck` in [src/app/pr/resolve-actions.ts](src/app/pr/resolve-actions.ts)
- **Problem:** Next.js sends server actions from one tab one at a time, so other actions in that tab wait
  until the check ends.
- **Fix:** run it as a background job that the browser polls, as review runs already do.

### 10. Worktrees of ended PRs are rarely removed

- **Where:** [src/server/pr/load.ts:170](src/server/pr/load.ts#L170), the only caller of `cleanupEndedPr`
- **Problem:** cleanup happens only when the user opens a PR after it has ended.
  [docs/product.md:193](docs/product.md#L193) promises automatic removal.
- **Fix:** also run it after each fetch, next to `reconcileDrafts`. Ask GitHub for the PR state first: a
  hidden repository also drops out of the lists. Keep any worktree that has changes.

### 11. Two first runs on one repository can clone it twice

- **Where:** `ensureClone` in [src/server/ai/repo-lookup.ts:77](src/server/ai/repo-lookup.ts#L77)
- **Problem:** two PRs of a repository that is not cloned yet can both find no clone and make one each.
  Later runs then fail with `repo_ambiguous` until the user removes a copy. There is also no limit on
  runs at the same time across PRs.
- **Fix:** take a lock per repository around clone and fetch, and cap the number of concurrent runs.

### 12. `review_runs` rows are never deleted

- **Where:** [src/server/db/schema.ts:405](src/server/db/schema.ts#L405)
- **Problem:** each row can hold a snapshot of Jira issues, including descriptions and comments. The table
  only grows, and that content stays for good.
- **Fix:** clear `linked_issues` on old runs (30 days would match closed drafts) and keep the rest of the
  row, because the metrics and the rule statistics use it.

## P3: when touching the area

### 13. Review and resolve duplicate their orchestration

- **Where:** `src/server/review/run.ts` (818 lines), `src/server/resolve/run.ts` (426),
  `src/app/pr/resolve-actions.ts` (761), `src/app/pr/review-actions.ts` (615)
- **Problem:** the sweep, registration, cancel, worktree preparation and audit steps exist twice.
- **Fix:** move the shared parts to `src/server/runs`, together with finding 5. Keep the actions thin.
- **Done:** the run registry, dead-run rule and worktree log entries are shared. Still open: the two run
  orchestrations and the long action files.

### 14. Nine of 14 server modules form one dependency cycle

- **Modules:** `ai`, `background`, `connections`, `inbox`, `issues`, `models`, `review`, `rules`, `settings`
- **Direct two-way pairs:** `ai`/`connections`, `background`/`inbox`, `background`/`settings`,
  `inbox`/`settings`, `issues`/`settings`
- **Fix:** move `notifier` and `autostart` out of `background`, and `recordActivity` out of `review`. Then
  cut the remaining edges and add an ESLint rule that keeps them cut.

### 15. No `.gitattributes`, and the README is out of date

- **Problem:** with `core.autocrlf=true` on Windows, one test fails on line endings
  (`tests/unit/review/review-prompt.test.ts`, "is byte-identical to the prompt before feature 011"). The
  README still says the app is read-only (lines 8 and 61), although it posts reviews and replies and
  pushes commits.
- **Fix:** add `* text=auto eol=lf` and correct the README.

## Dead code and dead docs

Scanned on the same commit. **List A is done.** Lists B and D are open. List C looks dead but is not.

### A. Deleted

- **17 exports that nothing used**, and the 5 imports they left behind:
  - functions: `stateWord`, `isApplicable`, `gitAvailable`, `clearResolveCache`, `isGithubErrorCode`,
    `readRunById`, `openReplyCount`, `getRun`, `listRunsOf`, `isDeleteReason`
  - types: `SetViewedInput`, `SetDoneInput`, `RecordOpenInput`, `ResolveFailureReason`,
    `ReviewFailureReason`, `TimelineNode`, `ThreadNode`
- **5 CSS utilities** in `src/app/globals.css`: `bw-bar`, `bw-t-bar`, `bw-b-bar`, `bw-r-bar`, `bw-l-hair`.
- **`AGENTS.md`**: a block generated by Next.js for `experimental.agentUpgrade`, which `next.config.ts` does
  not enable. If `next dev` writes it again, keep it.
- **11 of the 12 `specs/*/checklists/requirements.md` files.** Some old plans still name them in their folder
  trees.

Kept on purpose: `specs/008-design-refresh/checklists/requirements.md`. Its notes record the deferral of
FR-024, the reason for the REFLEX 23 waiver and three decisions still open for the user.

### B. Decide first

| Item                                                                                                                                                                         | Why it is a candidate                                                                                  | Recommendation                                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `canApply` in `src/lib/resolve/state.ts`, `isInsideWorktree` in `src/lib/ai/anchor-paths.ts`, `isStale` in `src/lib/review/staleness.ts`                                     | Only their own tests call them; the app does the same checks elsewhere                                 | Delete with their test cases                                                                                      |
| `src/lib/inbox/sample-data.ts` (409 lines)                                                                                                                                   | Only tests and the fixture stack use it                                                                | Move to `tests/support/`, do not delete                                                                           |
| `regenOf` on proposals, and the "Asked again" label in `ProposalBox.tsx:129`                                                                                                 | The value is always null: `src/server/resolve/run.ts` never sets it, so the label can never show       | An unfinished feature. Set the value on a regenerate, or delete the label, the field and the column               |
| `scripts/ai-proof.ts`, `src/lib/ai/draft-repo.ts`, `src/server/ai/draft-guard.ts`, `listLeftovers` in `worktree.ts`, `tests/ai/draft-repo.test.ts` and the `ai:proof` script | The proof tool of the feature 005 spike; the app never loads it. About 790 lines, plus `listLeftovers` | Keep until the live proofs still open in 007 (T099) and 009 (T085) are done. `listLeftovers` can serve finding 10 |
| Table `app_meta` (`appMeta` in `schema.ts`)                                                                                                                                  | Only `tests/integration/migrations.test.ts` reads it                                                   | Leave it. Removing it needs a migration and gains nothing                                                         |
| `.hallmark/shots/` (93 MB), `.lighthouseci/` (157 MB)                                                                                                                        | Local output, ignored by git                                                                           | `.lighthouseci/` can go. Keep the shots until 008 T083 is done: it compares them with the new screens             |

### C. Looks dead, but keep

- **The rest of `specs/`.** Comments in the code cite the research, data-model and contract files as the
  reason for a rule, and `schema.ts` names the data models as the documented schema. Six features also have
  open tasks: 001, 002, 003, 004, 007 and 008, plus the live proofs of 009.
- **`drizzle/`.** Every migration is needed to build a database from nothing.
- **`shadcn`, `tailwindcss` and `puppeteer-core`.** Scanners report them as unused. `globals.css` imports the
  first two, and the Hallmark gate uses the third.
- **`--space-*` and `--breakpoint-rail` tokens.** `design.md` documents the scale, and the `rail:` variant
  uses the breakpoint.
- **`FORBIDDEN_FLAGS`, `defaultChanged` and `realSinceLinesForTests`.** Only tests use them, on purpose.
  The first guards Principle XII.
- **`tests/fixtures/`.** Loaded by folder, not by name, so a text search finds no use.

### D. Out of date: corrected on 2026-12-31

| Where                                                       | What is wrong                                                                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| [README.md:8](README.md#L8), [README.md:61](README.md#L61)  | Says the app only reads from GitHub (finding 15)                                                                  |
| [README.md:95](README.md#L95)                               | Links the schema to the data model of 001, which describes only `app_meta`                                        |
| [README.md:106](README.md#L106)                             | Says lint stops pages from importing `src/server`. Pages may; components and `src/lib` may not                    |
| [README.md:180](README.md#L180)                             | The list of CI jobs leaves out `ai` (finding 3)                                                                   |
| [src/server/github/README.md](src/server/github/README.md)  | Says there are two writes, called only from `submit.ts`. Feature 009 added three in `operations/thread-writes.ts` |
| [src/lib/review/limits.ts:17](src/lib/review/limits.ts#L17) | Says to change the default verdict here. Since 012 it is a setting                                                |
| [src/server/db/schema.ts:585](src/server/db/schema.ts#L585) | Says feature 009 adds the activity page. It was 010                                                               |

**Checked after deleting list A:** typecheck, lint, build, bundle check, design checks and AI tests (266
pass, 2 skipped) are clean. Unit tests give the same result as before: 955 of 957. The integration, e2e and
visual tests were not run.

**Limits of the scan:** it did not look for unused component props, for single fixtures that no request
matches, or for tests that repeat each other.

## Suggested order

1. **First PR:** 1, 2 and 3. Small, and they stop lost work and unseen pushes.
2. **Second PR:** 6, 7, 8 and 15. Small and independent.
3. **One Spec Kit feature, "run and worktree lifecycle":** 4, 5, 9, 11 and 13. They share a root cause.
4. **Later:** 10, 12 and 14.

## What was checked

| Check                                      | Result                                                                                                                              |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint                            | Pass                                                                                                                                |
| Unit tests                                 | 955 of 957 pass. One fails on CRLF (15). `repos-folder.test.ts` timed out while other suites were running and passed when run alone |
| AI tests                                   | 266 pass, 2 skipped                                                                                                                 |
| Integration, e2e, visual, perf             | Not run                                                                                                                             |
| UI, accessibility, design rules, test code | Not reviewed                                                                                                                        |

Notes on the local environment:

- The review ran on Node 24, but the project requires Node 22.
- On Windows, Vitest fails every file with "failed to find the runner" when the shell's current folder is
  spelled `c:\...`. Change to the same folder as `C:\...` and it works.
