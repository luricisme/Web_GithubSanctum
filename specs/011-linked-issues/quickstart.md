# Quickstart: validating Linked Issues

How to prove the feature works. Automated checks use only invented keys (`ABC-7`, `AUTO-9`) and hand-written
fixtures (constitution XV). The one live check is at the end and needs you.

## Prerequisites

- Node 22 (`.nvmrc`), `npm ci`, local PostgreSQL up: `npm run db:up`, then `npm run db:migrate` (applies
  `0005_linked_issues.sql`).
- For the automated checks: nothing else. No Jira account, no Zephyr, no `.env` change.

## 1. Pure logic (no I/O)

```text
npm run test:unit -- tests/unit/issues tests/unit/review
```

Expected, mapped to the spec:

| Check | Spec |
|---|---|
| `ABC-7-AUTO-9.tc` gives two keys; `Scripts/…/ABC-7-Some/Script1.groovy` gives `ABC-7`; `Modules/Payment.tc` gives none; `nlx-1-2-uat` gives two | FR-005, FR-006 |
| a `+` line `// AUTO-5: workaround` gives `AUTO-5`; a context or `-` line does not | FR-005 |
| a body with `UTF-8` gives none; `…/browse/ABC-9` gives `ABC-9`; `PR-3` is dropped; 25 keys keep 20 and report 5 left out; each key remembers its source files | FR-005 to FR-007 |
| `isOpenDefect`: Bug/Defect without resolution yes; Bug with resolution no; Task without resolution no | clarification 2 |
| `issuesForBatch`: tied to the batch's files plus untied; linked issues follow their parent | FR-019 |
| `plain()` for wiki markup and for ADF; `issueToMarkdown` output is stable and breaks `<<<`; `safeIssueFileName` accepts `issues/ABC-7.md`, rejects `issues/../x.md`, `issues/abc-7.md`, `x.md` | FR-017 |
| Zephyr JWT and `qsh` against a fixed vector | research R3 |
| `buildReviewPrompt` with 0 issues is byte-identical to today; with 1 and with many shows the block and the bullet; hostile issue text cannot close the data block | FR-018 |
| `childEnv()` drops every Jira and Zephyr name (and the two aliases) | FR-004 |
| `jiraText()` for each status | FR-001, FR-002 |

## 2. The Jira and Zephyr module against fixtures

```text
npm run test:unit -- tests/contract/issues
```

Expected: the cases of the fixtures table in [contracts/jira-module.md](contracts/jira-module.md): comments and
links in one call, Zephyr steps over two pages, 404 and 403 for one issue with the others loaded, one notice
and no further requests after a 401, a one-step JQL for three linked issues, the shortened budget ending in
`timed_out`, every request a `GET`, no credential in any URL or log line.

## 3. Run, store and retry (real database, fake Copilot)

```text
npm run test:integration -- tests/integration/review-run.test.ts tests/integration/issues-store.test.ts
npm run test:ai
```

Expected:

- 3 keys, one 404 → 2 issue files exist next to `prompt.md` while the fake Copilot runs, the snapshot lists the
  failed key, the review ends `done` (US1, US4).
- 401 → fetching stops, one notice, the review ends `done` with findings (US4 2).
- repository not ticked → `fetchIssues` is never called (FR-011, SC-001).
- retry of failed batches → `fetchIssues` is never called and the same files are written, also when the first run stored null (SC-006).
- a batch tied to other files does not list or receive an unrelated issue (FR-019).
- the Copilot argument list is identical with and without issue files; the files are gone after the run (FR-020).
- a `startReviewRun` input carrying `keys` is refused as `invalid_input` (FR-008).
- `linked_issue_repos` rejects a case-different duplicate; the tick survives a fetch that rebuilds
  `known_repositories` (FR-003).

## 4. In the browser (fixture stack)

```text
npm run test:e2e -- tests/e2e/linked-issues.spec.ts
npm run test:visual            # new baselines for the Connections row, the checkbox, the run panel
```

The fixture stack has no Jira: it serves canned answers (research R10). Expected:

1. Setup → Connections shows the Jira row "Connected as …" (canned); with the canned "not configured" mode it
   lists missing names and Setup → Repositories shows every checkbox locked with its reason, a stored tick kept (US2).
2. Tick a repository, reload: still ticked.
3. Open a PR on that repository: "Linked issues: ABC-7, AUTO-9" appears before pressing anything; on an unticked
   repository nothing appears (US3 1, 2).
4. Press Review with AI: the stage reads "Loading linked issues", then the review runs; afterwards the panel lists
   loaded issues, "AUTO-9 · Bug · Open · linked from ABC-7", and one failed key with its reason (US3 3, US4 1).
5. axe finds no violation on Connections, Repositories and the PR files page at 375/768/1280px.

## 5. Quality gates (constitution IV, VIII)

```text
npm run typecheck && npm run lint && npm run format:check && npm run check:tokens
node .claude/skills/hallmark/scripts/sloplint.mjs <page> --render     # /setup/connections, /setup/repositories, a PR files page
npm run verify
```

Expected: zero sloplint FAIL; every REFLEX fixed or waived with a reason; the token check finds no hardcoded
value.

## 6. One live try (you decide, you name the issue)

Not automated and never run by an agent on its own (XV). With your Jira values in `.env`, restart the app:

1. Setup → Connections shows "Connected as <you>". If it does not, the row says what is missing.
2. Tick the draft test repository from `docs/test-repository.md`; open a PR there whose branch or title names an
   issue you choose.
3. Press Review with AI with a rule such as "Read the linked issues and check the PR does what they ask".
4. Check: the keys line, the stage, the loaded and failed lists, and that a finding names the issue key.
5. Confirm the run folder under `.sanctum-prompts` is gone afterwards, and that no Jira value appears in the
   app's log output.
