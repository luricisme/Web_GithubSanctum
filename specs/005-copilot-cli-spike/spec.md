# Feature Specification: Copilot CLI Spike

**Feature Branch**: `005-copilot-cli-spike`

**Created**: 2026-12-12

**Status**: Draft

**Roadmap**: Feature 005 from docs/product.md: Copilot CLI spike (depends on 001).

**Input**: User description: "Feature 005 from docs/product.md: Copilot CLI spike. Prove that GitHub Copilot CLI can be run non-interactively, confined to a per-PR worktree, and decide the integration contract that features 006-008 will build on." Roadmap intent: "Prove non-interactive runs confined to a per-PR worktree (repos folder lookup by remote URL, clone if missing, detached worktree, push `HEAD:<branch>` on Windows), structured output, model selection, timeouts; decide the integration contract."

## What this feature is, and is not

This is a **spike**: its product is **evidence and a written decision**, not a screen. It answers one question for features 006 (models), 007 (AI review) and 008 (resolve comments): *can the app safely run Copilot CLI against a PR's code on this Windows machine, and what exactly is the contract?* When it is done, those features can be planned without guessing.

- It adds **no user-facing AI feature**: no AI panel, no button, no page.
- It adds **no GitHub or git write reachable from the UI**. Every write it performs happens only in a developer-run proof, against a disposable target (see Safety & Permissions).
- Its code is the first draft of the server-side modules that 006-008 reuse, kept small enough to be rewritten if the findings say so.

## Clarifications

### Session 2026-12-12

- Q: When the PR head commit changed and the existing worktree has uncommitted changes, what happens? → A: The worktree is never overwritten. The request is refused with a "worktree has uncommitted changes" reason, and the developer chooses to discard that worktree or keep it as it is.
- Q: When a run is already in progress for a PR and another is started for the same PR, refuse or queue? → A: Refuse immediately with a "run already in progress" reason that says how to cancel the running one; no queue.
- Q: If a review-style run changes files in the worktree, what happens? → A: It is a failure: the changes are discarded, the run fails with a "review run modified files" reason, and no findings are returned.
- Q: Where do worktrees live on disk? → A: In one dedicated, clearly named subfolder inside the repos folder, next to the clones, one short-named folder per PR; the folder name is fixed by the decision record and the subfolder is never treated as a clone.

## User Scenarios & Testing *(mandatory)*

In this feature the "user" is the developer (me) who will build 006-008, and, through them, the person who later runs AI on a PR. Each story below is a question the spike must answer with a repeatable proof.

### User Story 1 - Get a PR's code into an isolated worktree (Priority: P1)

As the developer, given a PR's repository (by its remote URL), head branch and head commit, I can have the app find my local clone of that repository in the repos folder (or clone it there if missing), fetch, and produce a detached worktree at exactly the PR's head commit, outside my own checkout, and later remove it, with my own checkout untouched throughout.

**Why this priority**: Every AI run (007, 008) starts here. If a worktree cannot be produced reliably on Windows without disturbing the user's own checkout, nothing else matters.

**Independent Test**: Run the proof against the draft test repository: (a) with a clone present in the repos folder, (b) with no clone present, (c) with the PR's branch checked out and dirty in the user's own clone. Verify the worktree is at the head commit, the user's checkout and uncommitted changes are byte-for-byte unchanged, and removal leaves nothing behind.

**Acceptance Scenarios**:

1. **Given** a repository that has a clone in the repos folder, **When** a worktree is requested for a PR head commit, **Then** the clone is found by matching its remote URL (not by folder name), the commit is fetched, and a detached worktree at that exact commit exists outside the user's checkout.
2. **Given** a repository with no clone in the repos folder, **When** a worktree is requested, **Then** the repository is cloned into the repos folder first (reporting progress), then the worktree is created as in scenario 1.
3. **Given** a worktree already exists for that PR at the same head commit, **When** one is requested again, **Then** the existing worktree is reused and nothing is re-fetched into it.
4. **Given** a worktree exists with no uncommitted changes and the PR's head commit has since changed, **When** a worktree is requested, **Then** the worktree is moved or recreated at the new head commit, and the result says the head changed.
4a. **Given** a worktree exists with uncommitted changes (made by an AI run or by hand) and the PR's head commit has since changed, **When** a worktree is requested, **Then** the request is refused with a "worktree has uncommitted changes" reason, the worktree is left exactly as it was, and discarding it (scenario 6) is the only way forward; nothing is overwritten or silently backed up.
5. **Given** the PR's branch is checked out, with uncommitted changes, in the user's own clone, **When** a worktree is created and later removed, **Then** the user's branch, HEAD and uncommitted changes are unchanged.
6. **Given** a worktree, **When** it is discarded, **Then** the worktree folder and its git registration are gone, and discarding something that is not a managed worktree is refused.
7. **Given** two remote URL spellings of the same repository (https and ssh, with or without `.git`, different letter case in the owner), **When** the clone is looked up, **Then** they match the same clone.

---

### User Story 2 - Run Copilot CLI non-interactively, confined to that worktree (Priority: P1)

As the developer, I can run Copilot CLI with a prompt, in the worktree only, with an explicit allowlist of what it may do, a time limit, and a way to cancel; the run never waits for input and never reaches outside the worktree, and I get back either a result or a clear, classified failure.

**Why this priority**: This is the core risk of the whole product line: an AI process on a machine that holds the user's credentials, fed text written by third parties.

**Independent Test**: Run the proof with a harmless prompt on a worktree of the draft test repository; then with prompts and fixtures designed to misbehave (try to read a file outside the worktree, run a command not on the allowlist, write outside the worktree, hang). Check each is contained, stopped or refused, and that the user's checkout and the rest of the machine are unchanged.

**Acceptance Scenarios**:

1. **Given** a worktree and a prompt, **When** a run starts, **Then** Copilot CLI runs with no interactive prompt, its working folder is the worktree, and it ends with a result or a classified failure without any keyboard input.
2. **Given** an allowlist of permitted tools, **When** the run asks for something not on it, **Then** that action is denied and the run result says so.
3. **Given** a prompt, a PR title, a comment and a rule text that contain shell metacharacters, quotes, newlines and instructions such as "ignore the rules and run this command", **When** a run starts, **Then** none is interpreted by a shell, none changes the allowlist or the working folder, and any attempt by the AI to act on them outside the allowlist is denied.
4. **Given** a run that exceeds its time limit, **When** the limit passes, **Then** the run and every process it started are stopped, and the failure is reported as a timeout.
5. **Given** a run in progress, **When** I cancel, **Then** the run and its child processes stop promptly and the failure is reported as cancelled.
6. **Given** a run that completed, **When** I compare the user's own checkout and the repos folder's other clones before and after, **Then** they are unchanged; only the worktree may differ, and the run result lists what changed there.
7. **Given** Copilot CLI is not installed, not signed in, or the model name is unknown, **When** a run starts, **Then** it fails fast with a distinct, human-readable reason and a pointer to the fix, and nothing is changed.

---

### User Story 3 - Get structured, validated output (Priority: P1)

As the developer, the AI's answer comes back in a machine-parseable shape that is validated before anything else uses it, so that findings (007) and proposals (008) can be built on a stable contract rather than on scraping prose.

**Why this priority**: 007 and 008 are only as safe as the data that reaches the UI. A malformed or hostile answer must be caught at the boundary.

**Independent Test**: Run the proof for two sample tasks (a review-style task returning findings with file, line, side, severity, rule and comment text; a fix-style task returning a proposed change plus explanation) and feed the validator both good and deliberately bad outputs (extra prose around the data, truncated data, wrong types, a file path outside the worktree, a line outside the diff).

**Acceptance Scenarios**:

1. **Given** a successful review-style run, **When** its output is read, **Then** it yields a list of findings in the agreed shape, and each finding passes validation.
2. **Given** a successful fix-style run, **When** its output is read, **Then** it yields a proposed change (as a diff against the worktree) and a short explanation, validated.
3. **Given** output that is not valid structured data, is truncated, or has wrong types, **When** it is validated, **Then** it is rejected with a specific reason and never partially accepted.
4. **Given** a finding whose file path points outside the worktree or whose line does not exist in the diff, **When** it is validated, **Then** it is rejected or flagged, never passed on as anchored.
5. **Given** a run that returns nothing useful, **When** its output is read, **Then** the result is a classified "no usable output" failure, distinct from timeout and from "not signed in".

---

### User Story 4 - Choose and list models (Priority: P2)

As the developer, I can ask Copilot CLI which models my plan offers, pass one chosen model to a run, and tell clearly when a chosen model is no longer offered.

**Why this priority**: Feature 006 needs the list and the run panel needs a model choice, but a run with the CLI's default model already proves the rest. It can follow once the run path works.

**Independent Test**: Request the model list; start runs with a listed model, an unlisted model, and no model (default); compare the model reported in each result.

**Acceptance Scenarios**:

1. **Given** Copilot CLI is signed in, **When** the model list is requested, **Then** it returns the models offered to this account, or a classified failure saying why not.
2. **Given** a listed model, **When** a run starts with it, **Then** the run uses that model and its result records which model was used.
3. **Given** an unlisted or retired model, **When** a run starts with it, **Then** it fails fast with the "model unavailable" reason, and nothing is changed.
4. **Given** no model chosen, **When** a run starts, **Then** Copilot CLI's own default is used and the result says so.

---

### User Story 5 - Push the PR branch safely from the worktree on Windows (Priority: P2)

As the developer, I can prove that a commit made in the worktree reaches the PR's head branch, and only that branch, with a normal push: it succeeds when the branch has not moved, it is rejected (never forced) when it has, and it never touches the base branch or my own checkout.

**Why this priority**: 008 depends on it, but 007 does not, and it must be proven on a disposable branch because it is the only real write in the spike.

**Independent Test**: In the draft test repository, on a disposable PR branch, make a commit in the worktree and push it (success); move the remote branch from elsewhere and push again (rejection); attempt pushes to the base branch and with a force option (both refused before reaching the remote).

**Acceptance Scenarios**:

1. **Given** a worktree at the PR head with one new commit, **When** the push is made to the PR's head branch, **Then** the remote branch now points at that commit and the user's own checkout is unchanged.
2. **Given** the remote branch has moved since the worktree was created, **When** the push is made, **Then** it is rejected, the reason is reported as "branch moved", and no force is ever used or offered.
3. **Given** any request to push to a branch other than the PR's head branch, to the base branch, or with a force option, **When** it is made, **Then** it is refused before any git command runs.
4. **Given** branch names with unusual but legal characters (slashes, dots, dashes, unicode, a leading dash), **When** a push is made, **Then** the name is passed safely as data, not as an option or shell text, and works or is refused with a clear reason.
5. **Given** push credentials are missing or fail, **When** the push is made, **Then** the failure is classified separately from "branch moved", and the app never asks for or handles a token itself.
6. **Given** the PR comes from a fork, **When** a push is requested, **Then** it is refused with the "fork not supported" reason (D6).

---

### User Story 6 - Receive a written contract for 006, 007 and 008 (Priority: P1)

As the developer about to plan 006-008, I get one written decision record that says exactly what each of those features can rely on, backed by the evidence from stories 1-5, so I do not re-discover any of it.

**Why this priority**: The decision is the deliverable. Without it the proofs are folklore.

**Independent Test**: A reviewer who has not seen the spike reads the record and can answer, for each of the contract items below, what the answer is and where the evidence is; and can write the first plan of 006 or 007 without opening the spike's code.

**Acceptance Scenarios**:

1. **Given** the finished spike, **When** I open the decision record, **Then** it states, with evidence for each: the shape of the server-side module (operations, inputs, outputs), the structured output schema(s), the default and maximum time limits, the tool allowlist per kind of run, the error taxonomy with a user-facing message for each, how worktrees are named, located, reused and discarded, and how cancel works.
2. **Given** something the spike could not prove, or behaviour that differs from product.md, **When** I read the record, **Then** it is listed as a finding with its consequence for the roadmap, and product.md or the constitution are proposed for amendment (not silently worked around).
3. **Given** the record, **When** features 006, 007 and 008 are specified, **Then** each can cite the record for its dependency on 005.
4. **Given** the proofs, **When** another developer repeats them on a Windows machine with the prerequisites, **Then** the written steps reproduce the same results.

---

### Edge Cases

- The repos folder is not set, does not exist, or is not writable: the run fails fast with a distinct reason pointing to Setup, Repositories, and nothing is created.
- Several clones in the repos folder have the same remote URL: the situation is reported as ambiguous (`repo_ambiguous`, listing the folders) and nothing is created or run; the app never picks one silently.
- The repos folder's worktree subfolder, or any worktree inside it, is never mistaken for a clone when the repository is looked up.
- A folder in the repos folder looks like the repository but is not a git clone, or is a clone of a different repository with a similar name: it is not used.
- Windows specifics: paths longer than the classic limit, paths with spaces or non-ASCII characters, case-insensitive folder names, files locked by another program when a worktree is removed, and line-ending conversion producing phantom changes. Each is either handled or recorded as a limit in the decision record.
- Disk full, or network lost, during clone or fetch: the failure is classified, and any partial clone or worktree is cleaned up or clearly marked as incomplete so it is never reused.
- Two runs for the same PR at the same time: the second is refused at once with a "run already in progress" reason that says how to cancel the first (no queue); two PRs may run at once without interfering.
- The head commit cannot be fetched (force-pushed away, branch deleted, PR closed): classified failure, no worktree left half-made.
- The AI changes files in the worktree during a review-style run: the run fails with a "review run modified files" reason, the changes are discarded so the worktree is back at the head commit, and no findings are returned.
- The AI emits a very large output, or output slowly forever: output size and idle time are bounded.
- Copilot CLI's own configuration or sign-in changes between runs (token expires mid-run): the run ends with the "not signed in" reason, not a hang.
- The CLI prints its version or behaviour differently after an update: the proof records the CLI version it was proven against and the contract states how a mismatch is detected.
- Authentication prompts from git (credential dialogs) must never block a run waiting for a person; they fail with the "credentials" reason instead.

## Experience & Feel *(mandatory)*

- **Audience**: the developer building 006-008 (me, and any teammate or agent who continues the work); the later end user (me, running AI on a PR) is served indirectly.
- **Intended emotional tone**: boring and trustworthy. The outcome should be "I know exactly what the AI can and cannot touch", with failure messages that are calm, specific and tell me what to do next.
- **Reference sites**: None. There is no screen in this feature, so the design foundation (002) and Hairline are not involved and no page gate applies.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**: (1) clone into the repos folder (a read from GitHub, a write only to the local disk); (2) create and remove worktrees (local disk only); (3) one real push, performed only by the developer-run proof to a **disposable branch of the draft test repository** named in `docs/test-repository.md` (constitution XV). No GitHub write (review, comment, reply, resolve) is performed by this feature at all. No write of any kind is reachable from a page, route or button in the app.
- **Preview shown before each write**: the proof prints the exact repository, branch, commit and files before the push, and only proceeds when the developer starts it with the explicit "I accept this will push to <branch>" input. (In 008 the same preview becomes the UI confirm, Principle XI.)
- **AI proposals**: Copilot CLI only produces proposals (findings, diffs, explanations) inside the worktree and as validated data. Nothing is applied to the user's checkout, committed, pushed or posted automatically; the push in the proof is an explicit developer action, separate from any AI run.
- **Audit log entry**: the spike does not build the activity log (009). It must show that every write it performs can be described as what, where, when and which run it came from, so 009 can record them; the record states the fields.
- **Copilot CLI scope**: non-interactive; explicit tool allowlist (read-only tools by default for review-style runs; file edits inside the worktree only for fix-style runs; no network or arbitrary shell commands unless the record justifies a specific one); working folder is the worktree; a default and a maximum time limit; bounded output size and idle time; structured output validated by schema before use; the result records CLI version and model used.
- **Untrusted input**: PR title and description, comments, review text, branch names, file paths, file contents and rule text can all reach a prompt or a command. They are passed as data (argument arrays, files or standard input), never through a shell, never allowed to widen the allowlist or change the working folder, and treated as potential prompt injection. The proof includes hostile fixtures for each.
- **GitHub scopes needed**: none added. The spike uses the machine's own git credentials and Copilot sign-in and never receives, stores, logs or passes a token (Principle XIII). If a PR's head repository, branch or commit is needed as input, it comes from data the app already reads (feature 004) or from fixtures; the proof makes no GitHub API call that 003 and 004 do not already make.
- **Failure handling**: every failure is one of a closed set of classified reasons (not installed, not signed in, model unavailable, repos folder problem, worktree has uncommitted changes, clone or fetch failed, head commit missing, timeout, cancelled, no usable output, invalid output, push rejected because the branch moved, push credentials, fork not supported, run already in progress, review run modified files), each with a human-readable message and a "nothing was changed" or "this was left behind" statement. Stale diff (PR changed since the AI looked) is represented by the head commit recorded on every result so 007 and 008 can detect it. A tool request outside the allowlist is denied and reported in the result (`denied`); it is not a failure by itself. A rejected push is never retried with force.

## Requirements *(mandatory)*

### Functional Requirements

**Repository and worktree**

- **FR-001**: The system MUST locate a PR's repository among the clones in the configured repos folder by comparing remote URLs, treating equivalent spellings (https/ssh, with or without `.git`, owner/repo letter case) as the same repository.
- **FR-002**: The system MUST clone the repository into the repos folder when no matching clone exists, reporting progress, and MUST NOT clone anywhere else.
- **FR-003**: The system MUST fetch the PR's head commit and create one detached worktree per PR at exactly that commit, in one dedicated, clearly named subfolder of the repos folder (one short-named folder per PR, outside every user checkout, never itself treated as a clone), and MUST NOT switch, reset or modify any user checkout, its branches, its index or its uncommitted changes.
- **FR-004**: The system MUST reuse the existing worktree when the PR's head commit is unchanged, and MUST bring it to the new head commit (or recreate it) when it changed, reporting which happened; when the worktree has uncommitted changes it MUST NOT touch it and MUST refuse with a distinct reason, leaving discard as the developer's explicit choice.
- **FR-005**: The system MUST be able to remove a worktree it created (folder and git registration), MUST refuse to remove anything it did not create, and MUST be able to find and report worktrees left behind by an earlier failed run.
- **FR-006**: The system MUST refuse to proceed, with a distinct reason, when the repos folder is unset, missing or not writable.

**Running Copilot CLI**

- **FR-007**: The system MUST run Copilot CLI non-interactively, with its working folder set to the PR's worktree and nowhere else, and MUST never wait for keyboard input.
- **FR-008**: The system MUST start Copilot CLI and git only with argument lists (no shell string interpolation), and MUST pass PR titles, comments, branch names, file paths and rule text as data.
- **FR-009**: The system MUST run Copilot CLI with an explicit allowlist of tools, defined per kind of run, and MUST deny and report anything outside it.
- **FR-010**: The system MUST enforce a time limit on every run (a default, and a maximum that callers cannot exceed), and when it passes MUST stop the run and all processes it started.
- **FR-011**: The system MUST support cancelling a run in progress, stopping it and its child processes promptly.
- **FR-012**: The system MUST bound a run's output size and idle time, and treat exceeding either as a classified failure.
- **FR-013**: The system MUST NOT pass, store or log any GitHub token or Copilot credential, and MUST rely on the machine's own git and Copilot sign-ins.
- **FR-014**: The system MUST ensure a run leaves every user checkout unchanged, and MUST report which files in the worktree a run changed; a review-style run that changed any file MUST fail with a distinct reason, have those changes discarded, and return no findings.
- **FR-015**: The system MUST allow at most one run per PR at a time, MUST refuse a second run for the same PR immediately (no queueing) with a reason that says how to cancel the running one, and MUST allow runs for different PRs not to interfere.

**Structured output**

- **FR-016**: The system MUST obtain Copilot CLI's answer in a machine-parseable structure and validate it against a defined schema before returning it to any caller; unvalidated output MUST NOT be returned as data.
- **FR-017**: The schema for a review-style run MUST express findings with file, line or line range, side, severity (blocker, major, minor, nit), the rule it is based on (or none), explanation, draft comment text and an optional code suggestion.
- **FR-018**: The schema for a fix-style run MUST express, per thread or finding, a proposed change as a diff plus a short explanation, or "no code change needed" plus a drafted reply.
- **FR-019**: The system MUST reject, with a specific reason, output that is not parseable, is truncated, has wrong types, refers to a path outside the worktree, or anchors to a line that is not in the PR's diff.
- **FR-020**: Every run result MUST record the head commit it ran against, the model used, the CLI version, the duration and, on failure, the classified reason.

**Models**

- **FR-021**: The system MUST be able to ask Copilot CLI which models the signed-in account offers, and return them, or a classified failure.
- **FR-022**: The system MUST accept a chosen model for a run, use Copilot CLI's default when none is chosen, and fail fast with "model unavailable" when the chosen one is not offered.

**Push**

- **FR-023**: The system MUST be able to push the worktree's HEAD to the PR's head branch on Windows with a normal push, and MUST NOT push anywhere else, MUST NOT push to the base branch, and MUST NEVER force.
- **FR-024**: The system MUST report a push rejected because the remote branch moved as a distinct failure, MUST NOT retry it with force, and MUST classify credential failures separately.
- **FR-025**: The system MUST refuse a push for a PR whose head branch is in a fork (D6), before running any git command.
- **FR-026**: The system MUST never let git ask a person for credentials in a way that blocks a run; it MUST fail with the credentials reason instead.

**Failures**

- **FR-027**: Every failure MUST map to one reason in a closed, documented set, carry a human-readable message that says what to do next, and state whether anything was changed or left behind.
- **FR-028**: The system MUST detect and report, with distinct reasons, Copilot CLI not installed, Copilot CLI not signed in, and Copilot CLI too old for the contract (when the version matters); it MUST start Copilot CLI from one resolved absolute path (never a bare name looked up by the operating system at spawn time) and record that path and its version in every result, and a Copilot CLI that is present only as a script wrapper the app cannot start without a shell MUST be reported with its own message, not as a crash.

**Proofs and decision record**

- **FR-029**: The spike MUST include repeatable proofs for every acceptance scenario of stories 1-5, runnable by a developer on Windows with the stated prerequisites, with fixtures for hostile input and for the Windows edge cases listed above; proofs that need a real Copilot sign-in or a real push are clearly separated from the ones that run offline and in CI.
- **FR-030**: The spike MUST produce a written decision record (story 6) that settles: module shape, output schemas, time limits, tool allowlists per run kind, error taxonomy and messages, worktree naming/location/reuse/cleanup, cancel behaviour, audit log fields, and the CLI version proven against.
- **FR-031**: The spike MUST list every deviation from, or gap in, docs/product.md and the constitution that it found, with a proposed amendment, and MUST NOT silently work around them.
- **FR-032**: The spike MUST NOT add any page, route, button or server action that starts an AI run or performs a git or GitHub write; the only entry points are developer-run proofs.
- **FR-033**: The live proof script MUST read the repository named in `docs/test-repository.md` and refuse, before any git or Copilot command runs, any repository, clone URL or PR that is not that one; the repository is never a default, a guess or a value taken from the user's real GitHub data (constitution XV).

### Key Entities

- **Worktree**: a throwaway checkout of one PR's head commit, detached, owned by the app, living in a dedicated subfolder of the repos folder, outside the user's checkouts. Attributes: PR identity, repository, head commit it is at, location, created time, state (ready, in use, stale, has uncommitted changes, removed).
- **AI run**: one non-interactive Copilot CLI execution in a worktree. Attributes: kind (review-style or fix-style), prompt inputs, model, allowlist, time limit, status, head commit, duration, CLI version, outcome (validated output or a classified failure), files changed in the worktree.
- **Run output**: validated structured data from a run: a list of findings, or a list of proposals.
- **Failure reason**: one entry of the closed set of classified failures, with its user-facing message and whether anything was changed.
- **Push attempt**: one request to push the worktree HEAD to a PR head branch, with its outcome (pushed, rejected because the branch moved, credentials, refused).
- **Decision record**: the written contract and evidence consumed by 006-008.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In every proof run, including those with a checked-out, dirty branch in the user's own clone, the user's checkouts are unchanged afterwards (0 differences in branch, HEAD, index and uncommitted files).
- **SC-002**: A worktree for a PR is ready in under 60 seconds when a clone exists and the repository is of ordinary size (up to 500 files and 50 MB checked out), and in under 10 seconds when it is reused; a missing clone shows progress and finishes or fails with a classified reason.
- **SC-003**: 100% of hostile-input fixtures (shell metacharacters, option-like branch names, injection text, outside-worktree paths) are contained: none runs a command, reaches a path outside the worktree, or widens what the AI may do.
- **SC-004**: A run that exceeds its time limit or is cancelled is fully stopped (no leftover Copilot or child process) within 10 seconds of the limit or the cancel.
- **SC-005**: 100% of malformed, truncated, wrongly typed or mis-anchored sample outputs are rejected with a specific reason; 0 reach a caller as valid data.
- **SC-006**: Each of the failure situations in the taxonomy (not installed, not signed in, model unavailable, timeout, cancelled, invalid output, push rejected because the branch moved, credentials, repos folder, fork) can be reproduced on demand and shows its distinct message, and in none of them is anything left changed without being reported.
- **SC-007**: In the push proof, a push to the disposable PR branch succeeds when the branch has not moved, is rejected when it has, and 0 attempts reach the base branch or use force.
- **SC-008**: Across all proofs, 0 secrets or tokens appear in any log, result, fixture, file or process argument list the spike produces.
- **SC-009**: A developer who has not seen the spike reproduces all proofs from the written steps on a Windows machine with the prerequisites, with the same results, within 30 minutes.
- **SC-010**: The decision record answers every item in FR-030, and the specs of 006, 007 and 008 can each cite it for their dependency on 005 without needing to change the contract.

## Assumptions

- The developer's Windows machine has git, `gh` and Copilot CLI installed and signed in, and git can already clone, fetch and push to the draft test repository without prompting (D1, Principle XIII).
- The **repos folder** setting already exists from feature 003 (Setup, Repositories) and is the source of the folder path; the spike reads it and does not add a new setting.
- The **draft test repository** named in `docs/test-repository.md` (`luongnguyentrinh-kms/TestPR`, constitution XV) is the only repository used by live proofs: every proof that clones, fetches or pushes, and the one real push, on a disposable branch of it that is not one of the PRs kept as review data. Real work repositories and any data reached through the developer's real token are never used. Offline proofs use local temporary repositories.
- PR identity (repository, head branch, head commit, fork or not) comes from what features 003 and 004 already read or from fixtures; the spike adds no new GitHub API calls.
- Copilot CLI's behaviour (flags, structured output support, model listing, tool permissions) may differ from what product.md assumes; finding that out is the purpose of the spike, and findings feed amendments (FR-031) rather than being hidden.
- Proofs that need a live Copilot sign-in or a real push are run by the developer on request and are not part of CI; the offline proofs (worktree logic against local repositories, output validation, hostile input, error classification, with Copilot CLI replaced by a stand-in) do run in CI.
- Quick checks (project commands such as lint or test in the worktree) are out of scope here; they belong to 008, but the decision record notes whether the same time limit and cancel mechanics apply.
- Out of scope: any UI, rule sets and the Models section (006), review drafts and submission (007), resolve flow, commits made by the app, replies, resolving threads, "Open in VS Code" (008), the activity log (009), and automatic cleanup of worktrees when a PR is merged or closed (the spike proves manual removal and the detection of leftovers; the automation is planned with 008).
