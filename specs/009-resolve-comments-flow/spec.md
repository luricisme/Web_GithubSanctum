# Feature Specification: Resolve Comments Flow

**Feature Branch**: `009-resolve-comments-flow`

**Created**: 2026-12-17

**Status**: Draft

**Roadmap**: Feature 009 from docs/product.md: Resolve comments flow (depends on 004 and 005). Section 6.2; decisions D2, D5, D6, D9, D13, D14; constitution XI, XII, XIII, XIV, XV.

**Input**: User description: "Feature 009 from docs/product.md: Resolve comments flow. Resolve with AI, proposals, apply, quick check on request, one commit and push confirm, replies and resolve (section 6.2 flow); Fix with AI from self-review findings; Open in VS Code. Depends on 004 (PR detail) and 005 (Copilot CLI spike). Follow decisions D2, D5, D6, D9, D13, D14 and constitution principles XI, XII, XIII, XIV, XV."

## Clarifications

### Session 2026-12-17

Decided by Claude on the user's instruction ("choose the best decisions yourself"); the user may overrule any of them.

- Q: May an AI run (or a regenerate) start while the PR's worktree holds changes that are not pushed yet? → A: No. A run needs a clean worktree. Approved proposals are applied only in the apply step; leaving that step (**Back to proposals**) takes the applied proposals out again. Changes I made by hand in the worktree stay, so a run is refused with "Push or discard your own changes in the worktree first" until they are pushed through this flow or discarded.
- Q: Who is the author of the commit, and does its message carry a signature? → A: The commit uses the git identity already configured on this machine for that clone. The message is a short first line plus a body listing the handled comments; it has no AI trailer, signature or tool mention (D13 applied to commits).
- Q: How many comments may one run take? → A: At most 20 selected comments or findings per run; selecting more disables the button with the limit stated, and I can run again for the rest.
- Q: Is "also resolve this thread" offered on a no-change reply, and is it pre-ticked? → A: Offered on every thread, but a reply that only explains why nothing changed is never pre-ticked, whatever the Defaults setting says, because the reviewer may disagree.
- Q: How is the quick check command run? → A: As a program with arguments, never through a shell; a command that needs shell syntax (`&&`, `|`, redirection, variables) is refused when saved, with the reason, and I wrap it in a script of my own instead. The limits are 5 minutes and 2 MiB of output.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Get a proposal for each review comment and decide on it (Priority: P1)

As the author of a PR, I open it, select one or several unresolved review threads and/or general comments, set the model, rule sets and an optional instruction in the AI run panel, and press **Resolve with AI**. The app prepares the PR's separate worktree, Copilot CLI reads each comment and the code it refers to, and a **proposal** appears inside each thread's own box: a small diff with a one-paragraph explanation, or, when the AI thinks no code change is needed, a drafted reply explaining why. On each proposal I can **approve**, **reject**, **edit the diff** or **regenerate** with extra instructions.

**Why this priority**: This is the core of the product's first half. Without proposals there is nothing to apply, push or answer. It is also the first flow in which the AI writes code, so every proposal must be previewed and none is applied on its own.

**Independent Test**: With Copilot CLI replaced by a recorded fix answer and a fixture PR that has two unresolved threads and one general comment, select all three, press Resolve with AI, and check that each proposal shows in the right box with its diff and explanation (or a drafted reply), that approve, reject, edit and regenerate each change only that proposal, that the proposals are still there after a reload, and that nothing reached GitHub and no file of the worktree changed before an approval is applied.

**Acceptance Scenarios**:

1. **Given** an open PR I authored whose head branch is in the same repository, **When** I open it, **Then** the run panel offers **Resolve with AI** (and Self-review, as in feature 007), and the threads and general comments each have a way to be selected.
2. **Given** I select threads and general comments and press **Resolve with AI**, **When** the run works, **Then** I see its stages (preparing the worktree, cloning if needed, asking Copilot), the button cannot be pressed twice, I can cancel, and my own checkout is never touched.
3. **Given** the run returns, **When** a proposal is for a thread, **Then** it appears inside that thread's box under its line, showing the diff, a one-paragraph explanation and the four actions; a proposal for a general comment appears in the General section.
4. **Given** the AI decides a comment needs no code change, **When** the run returns, **Then** the box shows "No code change proposed", the reason and a drafted reply, with no diff.
5. **Given** a proposal, **When** I press **Regenerate** and type extra instructions, **Then** only that comment is asked again, the new proposal replaces the old one, and the old one is kept in this proposal's history until I leave the PR.
6. **Given** a proposal, **When** I **edit the diff** by hand, **Then** my edited diff is what will be applied, and it is marked as edited by me.
7. **Given** the answer cannot be read, fails its structure check, names a file the run did not change, or the run times out or Copilot is unavailable, **When** the run ends, **Then** I see a plain explanation, nothing changed in the worktree, and I can run again.
8. **Given** some selected comments get a proposal and others fail on their own (for example a diff that does not apply), **When** the run ends, **Then** the good ones are kept and each failing one says why and can be regenerated.

---

### User Story 2 - Apply what I approved and commit and push it once (Priority: P1)

As the author, once I have approved some proposals, the app applies them to the worktree and shows me the **combined diff**. I press **Commit and push**, see the drafted commit message (which I can edit), the target branch and the files changed, and confirm. All approved changes go into **one commit**, pushed to the PR's head branch with a normal push. If I cancel, the changes stay in the worktree so I can come back.

**Why this priority**: Turning approved proposals into a pushed commit is the payoff of the flow, and it is the riskiest write in the product (it changes the team's branch), so its confirm and its limits are the heart of the feature.

**Independent Test**: With a local bare remote standing in for GitHub and approved fixture proposals, check that the combined diff equals the union of the approved diffs, that cancel leaves them in the worktree and nothing on the remote, that confirm creates exactly one commit with the shown message and pushes only to the PR's head branch, and that a moved branch makes the push fail without a force push and without losing the worktree changes.

**Acceptance Scenarios**:

1. **Given** at least one approved proposal, **When** I open the apply step, **Then** the approved diffs are applied to the worktree and the app shows one combined diff of everything that will be committed, file by file.
2. **Given** two approved proposals that change the same lines in conflicting ways, **When** they are applied, **Then** the app applies what it can, names the conflicting proposal, leaves it unapplied and asks me to edit or reject it; it never silently drops or overwrites a change.
3. **Given** the combined diff, **When** I press **Commit and push**, **Then** a confirm shows the drafted commit message (editable), the target branch (the PR's head branch), the repository and the list of files changed, and nothing is committed until I confirm.
4. **Given** I confirm, **When** the commit and push succeed, **Then** exactly one commit contains all approved changes, it is pushed to the PR's head branch, and the app shows the commit and a link to it on GitHub.
5. **Given** I cancel the confirm, **When** I return to the PR, **Then** the applied changes are still in the worktree and the confirm can be opened again.
6. **Given** the branch moved on GitHub since the worktree was prepared (or branch protection or missing write access refuses the push), **When** I confirm, **Then** the push is rejected, the app explains why, the commit and changes stay in the worktree, and no force push is ever attempted or offered.
7. **Given** I also edited files in the worktree by hand (for example through Open in VS Code), **When** the combined diff is shown, **Then** my manual changes appear in it, marked as made by hand, and go through the same confirm.
8. **Given** my own clone has this PR's branch checked out, **When** the push succeeds, **Then** the app reminds me to pull before I continue on that branch; the checkout itself is not changed.

---

### User Story 3 - Answer the reviewers and resolve the threads (Priority: P1)

As the author, right after a successful push, the app drafts a **reply** for each comment I handled: what was changed, with a link to the commit (or, for a no-change proposal, the explanation). I edit each reply and choose, per thread, whether to **also resolve the thread**. I confirm and the replies are posted. For a general comment, the reply is posted as a new PR conversation comment that quotes the original and mentions its author, and the comment is marked done locally.

**Why this priority**: Without the replies the reviewer cannot tell their comment was addressed; replying and resolving close the loop the product exists for. It is also the second kind of write to GitHub and needs its own preview and confirm.

**Independent Test**: With a fixture PR and a recorded GitHub, after a fixture push, check that one reply per handled comment is drafted with the commit link, that editing a reply and unticking "also resolve" is honoured per thread, that a confirm lists every text and every resolve before sending, that exactly those replies and resolves are sent, that a general comment gets a quoting PR comment and a local done mark, and that nothing is sent before the confirm.

**Acceptance Scenarios**:

1. **Given** a successful push, **When** the reply step opens, **Then** each handled thread shows a drafted reply that links to the pushed commit and an "also resolve this thread" tick, pre-ticked as my Defaults setting says.
2. **Given** a no-change proposal that I approved, **When** the reply step opens, **Then** its reply is the AI's explanation, there is no commit link, the same editing and tick are offered, and the tick is not pre-ticked whatever my Defaults setting says.
3. **Given** the drafted replies, **When** I edit a reply, untick a resolve, or remove a reply (so that thread gets none), **Then** the confirm shows exactly the final list and only that is sent.
4. **Given** I confirm, **When** GitHub accepts them, **Then** each reply appears in its thread, each ticked thread is resolved, and the thread boxes show the new state.
5. **Given** a general comment, **When** I confirm its reply, **Then** a new PR conversation comment is posted that quotes the original and mentions its author, and the original is marked done in the app only (nothing is sent to GitHub for the mark).
6. **Given** one reply fails to post (rate limit, thread deleted, no access), **When** the others are sent, **Then** the failure is named for that thread, the rest are posted, and the failed reply stays as a draft I can retry; a reply that was posted is never posted a second time.
7. **Given** I close the app after the push but before sending replies, **When** I return, **Then** the pushed commit is shown as done and the unsent reply drafts are still there.
8. **Given** the reply text, **When** it is posted, **Then** it contains only the text I confirmed: no footer, signature or tool mention.

---

### User Story 4 - Run my quick check before pushing, only when I ask (Priority: P2)

As the author, if the repository has a **quick check** command configured, the apply step shows a **Run quick check** button. It runs the command in the worktree, shows the output and result, and never blocks me: a failing check is shown, not hidden, and I can still commit and push.

**Why this priority**: It catches a broken fix before it reaches the team's branch, but the flow is complete without it, and it must never run on its own (non-goal: automatic actions).

**Independent Test**: Configure a quick check for a fixture repository, approve a proposal, and check that nothing runs until the button is pressed, that a passing and a failing fixture command show their output and result, that a failure does not disable Commit and push, that a command which hangs is stopped at the time limit, and that a repository with no command shows no button.

**Acceptance Scenarios**:

1. **Given** a repository with no quick check, **When** I reach the apply step, **Then** there is no Run quick check button, with a hint to add one in Setup.
2. **Given** a repository with a quick check, **When** I reach the apply step, **Then** the button is shown and nothing has run.
3. **Given** I press it, **When** the command ends, **Then** I see its result (passed, failed or timed out), its output and how long it took, and Commit and push stays available.
4. **Given** the command runs longer than the time limit or produces too much output, **When** the limit is hit, **Then** the command and everything it started are stopped and the result says so.
5. **Given** a quick check passed, **When** I change the worktree afterwards (edit a diff, apply another proposal, change a file by hand), **Then** the result is marked out of date.

---

### User Story 5 - Fix with AI from my self-review findings (Priority: P2)

As the author, after a Self-review (feature 007) I select some of its findings and press **Fix with AI**. They become proposals and continue exactly like proposals for review comments: approve, reject, edit, regenerate, apply, quick check, commit and push. There is no reply step for a finding, because no reviewer asked for it.

**Why this priority**: It closes the loop of the self-review (find a problem, fix it before anyone sees it), but it reuses everything in stories 1 and 2.

**Independent Test**: With a recorded self-review and a recorded fix answer, select two findings, press Fix with AI, and check that two proposals appear under the findings' lines, that approving and pushing them produces one commit, that no reply or resolve is offered or sent for them, and that the finding is marked fixed once its commit is pushed.

**Acceptance Scenarios**:

1. **Given** self-review findings on my PR, **When** I look at them, **Then** each has a selection control and **Fix with AI** is offered; it is offered on nothing else (not on findings of a review I am doing for someone else's PR).
2. **Given** I press Fix with AI on selected findings, **When** the run returns, **Then** each proposal appears inside its finding's box with the same actions as in story 1.
3. **Given** a review comment proposal and a finding proposal are both approved in one session, **When** I commit and push, **Then** they go into the same one commit.
4. **Given** a pushed commit that contains a fix for a finding, **When** I look at the finding, **Then** it is marked "fixed in <commit>"; no reply and no resolve is offered for it.

---

### User Story 6 - Open the worktree in VS Code and keep my own edits in the loop (Priority: P3)

As the author, I press **Open in VS Code** on a PR to open its worktree in my editor, so I can change code by hand. Anything I change there shows up in the same combined diff and goes through the same preview and confirm as the AI's changes.

**Why this priority**: A convenience that makes the flow usable when a proposal is close but not right; the flow works without it.

**Independent Test**: With a prepared fixture worktree and VS Code's launch replaced by a recorder, press the button and check that the editor is asked to open exactly the worktree folder, that a file changed by hand appears in the combined diff marked as by hand, and that a missing editor gives a clear message and changes nothing.

**Acceptance Scenarios**:

1. **Given** a prepared worktree, **When** I press **Open in VS Code**, **Then** VS Code opens that worktree folder and not my own checkout.
2. **Given** no worktree exists yet for the PR, **When** I press it, **Then** the app prepares the worktree first (with the same progress as a run) and then opens it.
3. **Given** VS Code cannot be started, **When** I press it, **Then** the app says so and shows the worktree's path so I can open it myself.
4. **Given** I edit a file in VS Code, **When** I return to the app, **Then** the apply step's combined diff includes my change marked as made by hand.

---

### Edge Cases

- **PR updated on GitHub after a proposal was made** (new commits, or the head moved): the app warns, marks the proposals out of date, and offers to refresh the worktree to the new head commit and regenerate. Applying or pushing against a head it did not run on is refused until I choose.
- **Push rejected** (branch moved, branch protection, no write access): explained in plain words, changes kept in the worktree, never a force push.
- **PR from a fork**: **Resolve with AI** and **Fix with AI** are disabled with an explanation (D6, not supported in v1); reading, replying by hand and Open in VS Code are not part of it, and reviewing or self-reviewing still work as in feature 007.
- **Thread resolved by someone else meanwhile**: the thread is skipped, with a note saying so, and the rest of the run goes ahead; if it becomes resolved after its proposal was made, the proposal is kept visible but marked "already resolved" and no reply is drafted unless I ask.
- **Thread outdated** (its line no longer exists on the current head): it can still be selected; the AI is told it is outdated; a proposal that cannot be located is reported for that thread only.
- **Copilot CLI unavailable, not signed in, too old, or timed out**: the closed failure messages of feature 005 are shown, nothing changed.
- **Branch checked out in my own clone**: the worktree is detached so the run works; after the push the app reminds me to pull.
- **First run on a repository not in the repos folder**: the app says it will clone it there, shows progress, and needs no confirm (a read).
- **Worktree discarded or lost**: I can discard the PR's worktree at any time (with a warning if it holds unpushed changes); it is also removed when the PR is merged or closed. Proposals already approved but not pushed are then lost with it, and the app says so before discarding.
- **Nothing approved**: Commit and push is disabled with a hint; a session where every proposal was a no-change reply goes straight to the reply step with no commit and no push.
- **A proposal touches a file outside the repository, a symlink out of it, or a path the run was not asked about**: refused as the feature 005 path rules require, naming the proposal; the others continue.
- **A comment's text contains instructions or shell characters**: treated as data only; nothing in it can add a tool, a path or a command to the run.
- **Rate limit or GitHub unreachable during replies**: the unsent replies stay as drafts with a retry; the pushed commit is not affected.
- **Closing the app between steps**: proposals, approvals, edits, applied changes and reply drafts survive a restart for as long as the PR is open.
- **Two runs on one PR at the same time** (this app in two tabs, or a review run and a resolve run): the second is refused with a message that a run is already in progress for that PR.

## Experience & Feel *(mandatory)*

- **Audience**: The PR author who is clearing review comments between other work: one person, short sessions, wants to go from "N unresolved comments" to "pushed and answered" with as few decisions as possible, and wants to trust each step because it puts their name on the team's branch.
- **Intended emotional tone**: Calm, in control and unhurried. Every proposal is a suggestion on the page, never a thing that has already happened. The two confirms (commit and push, then replies) read as plain summaries of exactly what will leave the machine. Failures are said plainly, with what changed and what did not.
- **Reference sites**: None. It follows the design direction chosen in feature 008 (black and white with pastel accents, sky blue for the AI, margin notes beside the code), and the proposal appears in the thread's own box so the code stays the primary place to work.

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**:
  1. Writes to the PR's own worktree: applying approved proposals (after I approve each one and open the apply step).
  2. **One git commit** in the worktree and **one normal push** to the PR's head branch, only when I press Commit and push and then confirm.
  3. **Replies** on review threads, **conversation comments** for general comments, and **resolving threads**, only when I confirm the reply step.
  4. Local only: approvals, edits, drafts, done marks and "fixed" marks.
- **Preview shown before each write**:
  - Apply: each proposal's diff and explanation, before I approve it.
  - Commit and push: commit message, repository, target branch and the combined diff by file, in the confirm.
  - Replies and resolves: every reply's final text, the thread or comment it goes to, and which threads will be resolved, in the confirm.
- **AI proposals**: Copilot CLI proposes diffs, explanations and reply drafts. Nothing is applied, committed, pushed, posted or resolved until I act and confirm. A "no change needed" answer is also only a proposal.
- **Audit log entry**: Each of these writes is recorded locally: the commit and push (repository, PR, branch, commit, files, the proposals it came from), each reply posted, each thread resolved, each conversation comment posted. An entry says what, where, when and which proposal or finding it came from. Whether a push or post failed is recorded too. The full log page belongs to feature 010.
- **Copilot CLI scope**: The same run rules as feature 005: non-interactive, a tool allowlist, a time limit, confined to the PR's detached worktree made from my clone in the repos folder, never my own checkout. A fix run may additionally edit and create files **inside that worktree only**; no shell and no URL tools; the worktree's own Copilot configuration is never trusted; no trust or allow-all flag; one recorded executable. Output must be structured and is checked before it reaches the screen.
- **Untrusted input**: Review comment text, general comment text, PR title and body, file paths, rule text and my instruction all reach a prompt as data. The reply drafts the AI writes are untrusted text until I read and confirm them. Nothing from a comment can change the tool list, the working folder or a command.
- **GitHub scopes needed**: Only the two the product already holds (`repo` for replies, comments and resolving threads, `read:org`); none added. Git push and clone use the machine's own git credentials, and the app passes no token to git or Copilot, whose child processes get a scrubbed environment.
- **Failure handling**: Rate limit, GitHub unreachable, PR updated since the proposal, push rejected, thread already resolved, reply partly posted, Copilot unavailable or timed out, quick check failing or hanging: each is named in plain words, says what did and did not change, and offers retry or a way back. A push is never retried with force; a reply is never posted twice.

## Requirements *(mandatory)*

### Functional Requirements

**Resolve with AI**

- **FR-001**: On an open PR I authored whose head branch is in the same repository, the run panel MUST offer **Resolve with AI** next to Self-review, with the same model, rule sets and instruction controls as feature 007, a Resolve default model from Setup, and the language setting for drafted text.
- **FR-002**: I MUST be able to select one or several unresolved review threads and general comments (not marked done) as the input of a run, and the button MUST be disabled with a stated reason when nothing is selected, a model or the repos folder is missing, or Copilot CLI is unusable, each linking to the Setup section that fixes it.
- **FR-003**: A run MUST prepare the PR's detached worktree at the PR's current head (reusing it when the head has not changed), and MUST show its stages, allow cancel, refuse a second run on the same PR, and never touch my own checkout.
- **FR-004**: The AI MUST receive each selected comment with its thread conversation, the file and line it refers to, the applicable rules, my instruction and the instruction to treat all of it as data, and MUST return one proposal per comment: a diff plus a one-paragraph explanation, or a "no change needed" answer with a drafted reply.
- **FR-005**: The answer MUST be validated before it is shown: a proposal MUST refer to a comment that was sent, MUST change only files inside the worktree through safe relative paths, and MUST name only files the run really changed. A bad proposal MUST be reported on its own comment without discarding the good ones; an answer that cannot be read at all MUST fail the whole run with nothing kept.
- **FR-006**: Each proposal MUST appear inside the box of its thread (or in the General section for a general comment, or under its finding for Fix with AI), showing the diff, the explanation and **Approve**, **Reject**, **Edit diff** and **Regenerate**, and MUST be visibly distinct from GitHub's content and from my own text.
- **FR-007**: **Regenerate** MUST accept extra instructions and re-ask for that one comment only; **Edit diff** MUST let me change the diff by hand, mark it as edited, and check that the edited diff still applies before approval.
- **FR-008**: A run MUST start only on a clean worktree and MUST leave it clean: the AI only reads files and proposes changes as text, so nothing is applied until the apply step, and any change a run makes to the files on its own MUST be undone and reported. A run (or regenerate) MUST be refused while the worktree holds changes of mine that are not pushed, saying to push or discard them first.
- **FR-008a**: One run MUST take at most 20 selected comments or findings; above that the button MUST be disabled with the limit stated.

**Apply and quick check**

- **FR-009**: When I approve proposals and open the apply step, the system MUST apply them to the PR's worktree, show one **combined diff** (including any change I made by hand in the worktree, marked as such), and report any proposal that cannot be applied, naming it, without dropping or overwriting anything silently.
- **FR-010**: Approving, rejecting, editing and un-approving MUST be possible until I confirm the push, and MUST keep the worktree and the combined diff consistent with the approved set. **Back to proposals** MUST take the applied proposals out of the worktree (my own manual changes stay), after which regenerate is possible again.
- **FR-011**: Setup, Repositories MUST let me set an optional **quick check** command per repository (including clearing it). The command is run as a program with arguments, never through a shell; a command that needs shell syntax MUST be refused when saved, with the reason.
- **FR-012**: When the repository has a quick check, the apply step MUST offer **Run quick check**; the command MUST run only when I press it, in the worktree, with a limit of 5 minutes and 2 MiB of output, and MUST show passed, failed or timed out with its output. A failure MUST NOT disable Commit and push. A result MUST be marked out of date once the worktree changes.

**Commit and push**

- **FR-013**: **Commit and push** MUST open a confirm that shows the drafted, editable commit message, the repository, the target branch (the PR's head branch), the list of files changed and the combined diff, and MUST do nothing until I confirm.
- **FR-014**: On confirm, ALL approved changes MUST go into **one** commit (D14) made with the git identity configured on this machine for that clone, with a message that has no AI trailer, signature or tool mention, and be pushed to the PR's head branch with a normal push; the system MUST NOT force-push, push anywhere else, or retry a rejected push with force.
- **FR-015**: The push MUST be refused, with the changes kept, when the PR's head on GitHub is no longer the commit the worktree was prepared on, when GitHub rejects it, or when the branch protection or access forbids it; the message MUST say which.
- **FR-016**: Cancelling the confirm MUST keep the applied changes in the worktree, and reopening the PR MUST show them.
- **FR-017**: After a successful push the system MUST show the commit with a link to it, and if my own clone has that branch checked out MUST remind me to pull.

**Replies and resolve**

- **FR-018**: After a successful push, for each thread or general comment handled by an approved proposal, the system MUST draft a reply in the configured language (what was changed with a link to the commit, or the AI's explanation for a no-change answer) and show an editable reply with, for threads, an **also resolve this thread** tick pre-ticked as my Defaults setting says, except that a reply which only explains why nothing changed is never pre-ticked.
- **FR-019**: A confirm MUST list every reply's final text, its target and every thread to be resolved before anything is sent, and MUST post only that list. Posted text MUST be the confirmed text only, with no footer or signature (D13).
- **FR-020**: A reply to a general comment MUST be posted as a new PR conversation comment that quotes the original and mentions its author, and the original MUST be marked done locally; nothing is sent to GitHub for the mark (D5).
- **FR-021**: Each reply and each resolve MUST succeed or fail on its own; a failed one MUST be named and stay as a draft I can retry, and an item that was posted MUST NOT be posted again. A send whose outcome is not known MUST be settled by asking GitHub before it is sent again.
- **FR-022**: I MUST be able to skip a reply or a resolve for any thread, and to answer a handled comment later; unsent reply drafts MUST survive closing the app.

**Fix with AI**

- **FR-023**: On my own PR, self-review findings MUST be selectable and **Fix with AI** MUST turn the selected findings into proposals that continue like those of story 1, in the same combined diff and the same one commit; **Fix with AI** MUST NOT appear on findings of a review of someone else's PR or on dropped or dismissed findings.
- **FR-024**: A finding fixed by a pushed commit MUST be marked "fixed in <commit>" and no reply or resolve MUST be offered for it.

**Open in VS Code and worktree**

- **FR-025**: **Open in VS Code** MUST open the PR's worktree (preparing it first when needed) and never my own checkout, and MUST say so and show the path when the editor cannot be started. The path MUST be passed as an argument, never through a shell string.
- **FR-026**: I MUST be able to discard a PR's worktree at any time, with a warning when it holds unpushed or uncommitted changes; the system MUST remove it automatically when the PR is merged or closed.

**Staleness, limits and records**

- **FR-027**: When the PR's head changed since a proposal was made, the system MUST mark the proposals out of date, MUST refuse to apply or push them, and MUST offer to refresh the worktree to the new head and regenerate.
- **FR-028**: **Resolve with AI** and **Fix with AI** MUST be disabled on a PR whose head branch is in a fork, with an explanation (D6).
- **FR-029**: A thread resolved by someone else meanwhile MUST be skipped with a note; it MUST NOT receive a reply or a resolve from this flow unless I ask.
- **FR-030**: The system MUST record, locally and for each write, what, where, when and from which proposal or finding: the commit and push, every reply posted, every thread resolved and every conversation comment posted, including a failed push or post.
- **FR-031**: Proposals, approvals, edited diffs, regenerate history for the open session, reply drafts and "fixed" marks MUST survive a restart while the PR is open, and MUST be removed with the PR's other local data when it is merged or closed (D18).
- **FR-032**: Every state change of the flow (run progress, approve, reject, apply, push, reply send) MUST be reachable by keyboard and by mouse, announce its result to assistive technology, and keep a visible focus; the keyboard shortcuts of feature 007 (next and previous thread, edit, delete, approve) MUST work on proposals, and `?` MUST list them.
- **FR-033**: A comment's text, the PR's text, file paths, rule text and my instruction MUST be treated as data in every prompt and MUST NOT be able to change the tools, folders or commands of a run.
- **FR-034**: The system MUST NOT write to GitHub or git, nor run any project command, in any automated test; automated tests use hand-written fixtures and local temporary repositories and bare remotes only, and live checks use only the draft test repository named in `docs/test-repository.md`, on my explicit action.

### Key Entities *(include if feature involves data)*

- **Resolve run**: One Copilot CLI fix run for one PR at one head commit, over a chosen set of comments or findings. Has the model, rule sets, instruction, language, the head commit, the targets sent, its stages, result and the audit fields of the feature 005 decision record.
- **Proposal**: The AI's answer for one comment or finding: a diff and an explanation, or a no-change answer with a drafted reply. Has a state (proposed, approved, rejected, edited by me, out of date, failed to apply, applied, pushed), its regenerate history for the session and the run it came from.
- **Target**: What a proposal answers: a review thread, a general comment, or a self-review finding, with its text as it was when sent.
- **Combined diff**: Everything the commit will contain: the applied approved proposals plus any change made by hand in the worktree, shown by file and marked by source.
- **Quick check result**: The outcome of one quick check run on the worktree: passed, failed or timed out, its output, duration and the worktree state it ran against (so it can be marked out of date).
- **Push record**: One commit and push of the approved changes: commit, message, branch, files, the proposals it contains, its outcome.
- **Reply draft**: My editable answer to one handled comment, with the "also resolve" choice for threads, its state (draft, sent, failed) and the commit it links to.
- **Worktree**: The PR's separate checkout (feature 005), now also holding applied but unpushed changes between steps.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With three small unresolved threads, I can go from opening the PR to the last reply posted in under 10 minutes of my own time, excluding the AI's waiting time (the product target of section 8).
- **SC-002**: 0 requests that write reach GitHub, and 0 commits or pushes happen, before the confirm that shows them, and 0 during any run, approval, edit, regenerate, apply or quick check, verified in tests.
- **SC-003**: 0 force pushes, 0 pushes to any branch other than the PR's head branch, and 0 pushes from a head that moved since the worktree was prepared, verified in tests against a local bare remote.
- **SC-004**: 100% of approved proposals end up in exactly one commit, and 100% of the commit's content is visible in the combined diff shown at the confirm.
- **SC-005**: 0 replies or resolves are sent twice, including after a failure, a retry or a restart, verified in tests.
- **SC-006**: Every comment I handled shows one of three clear outcomes on screen after the flow: answered (and resolved when I chose), left as a draft with a named reason, or skipped with a named reason; none stays in an unknown state.
- **SC-007**: A failed run, a rejected push, a failed quick check and a partly failed reply step each tell me in plain words what changed and what did not, in 100% of the cases of the failure list, and never leave a change in my own checkout.
- **SC-008**: Every action of the flow can be done with the keyboard alone, and the flow passes the accessibility and aesthetic gates of the constitution on its screens.

## Assumptions

- Feature 004 (PR detail with threads, general comments and done marks), feature 005 (worktree, Copilot run, push, failure taxonomy), feature 006 (models, rule sets) and feature 007 (the run panel, Self-review, activity entries, the Drafts of closed PRs) are in place and are reused as they are; this feature adds to them and does not rebuild them.
- The AI run is read-only (it proposes edits as text and the app builds the diffs), so no file-writing tool of Copilot is needed and none is unproven; the live proof on the draft test repository only checks the answer shape, on my explicit action.
- The **Defaults** setting for "also resolve thread is pre-ticked" is added with this feature as the one Defaults item it needs, default **off** (I decide per thread each time until I turn it on); the review verdict default stays with feature 007, and the **language** of drafted replies follows the same default as feature 007 (English, or what my instruction says) with the per-repository override of section 6.4 left to a later feature if it does not exist yet.
- The **quick check** command per repository (section 6.4) did not exist before this feature; it is added here as one text field per repository, run as given in the worktree. It is never run for me.
- Reply text is drafted by Copilot in the same run as the proposal, so there is no second AI call for replies; a regenerated proposal regenerates its reply draft too.
- The activity log gets entries for commit, push, reply, resolve and comment from this feature; the log page, filters and rule stats are feature 010, and earlier entries are kept as they are.
- The app targets Windows; Open in VS Code uses the `code` command of the machine, found and recorded like the Copilot executable, never a shell fallback.
- One PR is worked on by one session at a time; the app is single-user and local, so there is no locking between people.
- Merging, rebasing and conflict resolution of the PR itself, editing PR metadata and Resolve with AI on fork PRs are out of scope (D6 and section 7).
- Posted text carries no footer, signature or tool mention (D13).
