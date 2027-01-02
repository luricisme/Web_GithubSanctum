# Feature Specification: AI Review → Line Comments

**Feature Branch**: `007-ai-review-line-comments`

**Created**: 2026-12-14

**Status**: Draft

**Roadmap**: Feature 007 from docs/product.md: AI review → line comments (depends on 004, 005 and 006).

**Input**: User description: "Feature 007 from docs/product.md: AI review → line comments. Review with AI, findings shown inline on the code as a local draft review (edit / delete / add own), submit as one review (6.3 flow); re-review of changes since my last review; delete reasons; Save as rule; Self-review on my PR (findings only); keyboard shortcuts. Depends on 004, 005, 006."

## Clarifications

### Session 2026-12-14

- Q: What happens to a draft that still holds unsent comments when its PR is merged or closed? → A: The PR's other local data is removed as in D18, but the draft is kept read-only until I discard it or 30 days after the PR closed, whichever comes first; it cannot be submitted.
- Q: When some findings of an AI answer point at lines that are not in the diff, are only those findings dropped or is the whole run treated as failed? → A: Only the bad findings are dropped; the valid ones go into the draft, with a notice of how many were dropped and a short list (file, line) to read. An answer that cannot be read at all, or fails its structure check, still fails the whole run.

### Session 2027-01-03

- Q: How does a reviewer who does not know the j and k keys get to the AI comments from deep in the files? → A: Previous and next buttons for the AI comments stay in the sticky row of the tabs, with the position ("AI 3/12"). Stepping starts from what is on screen, not from the first comment (FR-037).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Review a PR with AI and see the findings on the code (Priority: P1)

As a reviewer, I open a PR that is waiting for my review and use the **AI run panel** on its detail view. I pick the model (pre-filled with my Review default), tick or untick the rule sets that apply to this repository (pre-ticked from my Setup), optionally write a short instruction such as "security only", optionally limit the review to some files, and press **Review with AI**. The app prepares the PR's separate worktree, Copilot CLI reads the diff and the surrounding code against my rules, and the **findings** appear **inline in the Files changed view**, each as a comment box under its line or line range, the way GitHub shows review comments. A side panel lists all findings so I can jump between them. Together they form a **local draft review**; nothing is sent to GitHub.

**Why this priority**: This is the core of the product's second half. Without findings on the code there is nothing to edit, submit or learn from. It is also the first feature that runs a review, which product decision D11 chose to prove AI quality before any code-writing flow.

**Independent Test**: With Copilot CLI replaced by a recorded review answer and a fixture PR, open the PR, press Review with AI, and check that every finding in the answer appears under the right line with severity, rule, explanation, draft comment and (where given) a suggested change, that the side panel lists them all, that the draft is still there after reloading the page, and that no request that writes reached GitHub. Delivers a visible, rule-backed AI review even before editing or submitting exist.

**Acceptance Scenarios**:

1. **Given** an open PR awaiting my review, **When** I open its detail view, **Then** an AI run panel shows the model, the rule sets and an optional instruction, with one **Review with AI** button; no control for resolving comments appears.
2. **Given** Setup has a Review default model and at least one applicable rule set, **When** I open the panel, **Then** the default model is selected and the rule sets that the Effective rules preview lists for this repository are pre-ticked, each of which I can untick for this run.
3. **Given** no model is ticked in Setup, or the Review default is missing or flagged "no longer offered", **When** I open the panel, **Then** the button is disabled and the panel says what is missing with a link to Setup → Models; the same for a missing repos folder or an unusable Copilot CLI, with a link to the right Setup section.
4. **Given** no rule set applies to this repository, **When** I run the review, **Then** the run goes ahead with general good practice and the panel and every finding say that no rules were applied.
5. **Given** I press **Review with AI**, **When** the run is working, **Then** I see its stages (preparing the worktree, cloning if needed, reviewing), the button cannot be pressed twice, I can **cancel**, and my own checkout is never touched.
6. **Given** the run finishes, **When** findings are returned, **Then** each one appears as a comment box under its line (or range, on the left or right side of the diff) showing severity, the rule it comes from (or "general practice"), the explanation, the draft comment text and, when present, the suggested change shown as GitHub's "Suggested change" diff.
7. **Given** findings exist, **When** I look at the side panel, **Then** it lists every finding with file, line, severity and rule, and selecting one scrolls the diff to its box.
8. **Given** the AI answer cannot be read, fails its structure check, is empty or the run times out, **When** the run ends, **Then** I see a plain explanation, nothing is saved to the draft, and I can run again.
9. **Given** the answer is readable but some findings point at files or lines that are not in the diff, **When** the run ends, **Then** the valid findings go into the draft and I see a notice "N findings were dropped because they are not on changed lines" with a short list (file, line) I can open; none of the dropped findings appears as a comment.
10. **Given** a finding is shown, **When** I compare it with a comment from another reviewer and with one I wrote, **Then** the three are visually distinct (what is on GitHub, what the AI suggests, what I wrote).
11. **Given** I close the browser or the app and come back, **When** I reopen the PR, **Then** the draft with all its findings is there.

---

### User Story 2 - Edit, delete or add comments in the draft (Priority: P1)

As a reviewer, I go through the draft in the diff. On any finding I can **edit** the comment text and the suggested change in place, or **delete** it, choosing in one click why (wrong, not relevant, duplicate, too minor) if I want to. Deleted findings stay restorable until I submit. I can click any line of the diff to **add my own comment** in the same kind of box. The draft saves as I go.

**Why this priority**: The AI only proposes; this is where I make the review mine and keep noise off my teammates (product principles 1 and 3). The reasons I give are also what later tells me which rules are noisy.

**Independent Test**: In a draft of four findings, edit one text, delete one with the reason "duplicate", delete one with no reason, add my own comment on an unchanged context line and on a changed line, restart the app, and check that the draft shows exactly those changes; restore one deleted finding and check it returns to its place. Delivers a fully curated draft without GitHub involved.

**Acceptance Scenarios**:

1. **Given** a finding box, **When** I choose Edit, **Then** its comment text and suggested change become editable in place; saving keeps my text, and the box shows that I edited it.
2. **Given** I am editing, **When** I leave the box with unsaved changes, **Then** the app asks whether to keep or discard them.
3. **Given** a finding, **When** I choose Delete, **Then** it disappears from the diff, I am offered the four reasons in one click and may skip the choice, and the finding moves to a "deleted" list where I can restore it until I submit.
4. **Given** a deleted finding is restored, **When** I look at the diff, **Then** it is back under the same line with my earlier edits intact.
5. **Given** the diff, **When** I click a line, **Then** a new empty comment box opens there; I can write text, optionally a suggested change, and save it as my own comment.
6. **Given** a range of lines is selected, **When** I add a comment, **Then** it is anchored to the whole range on the chosen side.
7. **Given** a suggested change is being written for a line on the deleted (left) side, **When** I try to save, **Then** the app explains that a suggestion needs a changed or added line and refuses it.
8. **Given** an empty comment, **When** I try to save it, **Then** it is refused with the field named.
9. **Given** a comment I wrote myself, **When** I delete it, **Then** it leaves the diff and joins the "deleted" list like an AI finding, restorable until I submit; the reason choice is offered the same way.
10. **Given** a draft with edits, **When** I reload or restart, **Then** every edit, deletion, reason and own comment is still there.

---

### User Story 3 - Submit the draft as one GitHub review (Priority: P1)

As a reviewer, when the draft is ready I press **Submit review**. The app shows every comment that will be posted exactly as GitHub will show it, lets me choose the verdict (**Comment**, **Approve** or **Request changes**) and write an optional summary (it can draft one from the comments), checks that every comment's line still exists in the current diff, and, only after I confirm, posts all comments, the verdict and the summary to GitHub as **one review** in a single request.

**Why this priority**: Without a safe submit, findings are only a reading aid. This is the one place where the app writes to GitHub in my name, so it carries the product's central promise: nothing is posted without a preview and an explicit confirm.

**Independent Test**: With a fake GitHub that records requests, submit a draft of three comments with the verdict "Request changes" and a summary; check that exactly one create-review request was sent, with exactly the previewed comments, verdict and summary; that the local draft was kept until the fake accepted it; that an activity-log entry was written; and that no write happened before the confirm. Then repeat against a fake that rejects the review and check that the draft is intact.

**Acceptance Scenarios**:

1. **Given** a draft with at least one comment, **When** I press **Submit review**, **Then** a confirm step lists every comment to be posted (file, line or range, side, the exact text GitHub will receive, suggested change) and the number of comments I deleted and will not send.
2. **Given** the confirm step, **When** I choose the verdict, **Then** the three verdicts are offered; the default is Comment; Request changes needs a summary or at least one comment.
3. **Given** the confirm step, **When** I press **Draft a summary**, **Then** the app proposes a summary based on the comments that I can edit or empty; nothing is posted by drafting.
4. **Given** the confirm step, **When** the app checks the comments against the current diff of the PR, **Then** any comment whose file or line no longer exists is listed and cannot be submitted until I re-anchor it to another line of the current diff or drop it.
5. **Given** the PR has new commits since the AI looked, **When** I open the confirm step, **Then** I am told that the findings may be out of date and offered a re-run (User Story 5) before posting.
6. **Given** I confirm, **When** the app sends the review, **Then** all comments, the verdict and the summary go in a single request, and while it runs the confirm cannot be pressed twice.
7. **Given** GitHub accepts the review, **When** the result returns, **Then** the draft is marked submitted, I see a link to the review on GitHub, and the submission is recorded in the activity log.
8. **Given** GitHub refuses the review (rate limit, lost access, a rejected position, network error), **When** the result returns, **Then** I see why in plain words, nothing was posted, and the draft is untouched.
9. **Given** the connection dropped and the app cannot tell whether GitHub accepted the review, **When** I come back to the PR, **Then** the app first checks GitHub for the review and shows its state before it allows another submit, so a review is never posted twice.
10. **Given** a draft with no comments, **When** I press Submit review, **Then** only the verdict **Approve** is allowed, with an optional summary, and the confirm step shows that no line comments will be posted.
11. **Given** the text posted, **When** I compare it with the preview, **Then** it is identical, and it carries no footer or signature.

---

### User Story 4 - Pick up a pending review I started on github.com (Priority: P2)

As a reviewer, I may already have a pending review on this PR that I started on github.com. When I open the PR in the app, its comments are loaded into my local draft, marked **from GitHub pending review**, and I can edit, delete or keep them like any other comment. When I submit, the confirm step tells me that the GitHub pending review will be replaced.

**Why this priority**: GitHub allows only one pending review per person, so without this a submit would either fail or silently drop what I had begun. It is a guard on User Story 3, not part of the first happy path.

**Independent Test**: With a fake GitHub that holds a pending review with two comments, open the PR, check that both appear marked as from GitHub, edit one, delete one, add one of my own, submit, and check that the fake saw the pending review deleted and one new review created with the remaining comments. Then repeat with a fake that fails the creation and check that the local draft still holds all comments.

**Acceptance Scenarios**:

1. **Given** I have a pending review on the PR, **When** I open the detail view, **Then** its comments are in my draft, marked "from GitHub pending review", and distinct from AI findings and my own comments.
2. **Given** such a comment, **When** I edit or delete it, **Then** it behaves like any other comment in the draft, and nothing changes on GitHub yet.
3. **Given** a pending review exists, **When** I open the Submit confirm step, **Then** it says plainly that the GitHub pending review will be deleted and replaced by this review.
4. **Given** I confirm, **When** the app replaces it, **Then** the pending review is deleted and the full draft is posted as one review; the local draft is kept until GitHub accepts the new review.
5. **Given** the new review is refused after the pending review was deleted, **When** I look at the draft, **Then** every comment, including those that came from the pending review, is still in it and can be submitted again.
6. **Given** I have no pending review, **When** I open the PR, **Then** nothing about pending reviews is shown.

---

### User Story 5 - Re-review changes since my last review, and handle a PR that moved (Priority: P2)

As a reviewer, if I reviewed this PR before and new commits arrived, I choose between **Only changes since my last review** (the default then) and the whole PR when I start a review. If the PR changes after the AI looked, findings are marked **possibly out of date** and the app offers a re-run instead of letting me post against an outdated diff.

**Why this priority**: Reviews are often a second round. Without a "since last review" choice every round repeats the same remarks; without staleness marks, comments land on moved lines (product principle 5).

**Independent Test**: With a fixture PR on which my last review points at an earlier commit and two commits followed, open the panel and check that "Only changes since my last review" is the default and that a run covers only the difference between that commit and the current head; then move the fixture's head again and check that existing findings show the stale mark and that Submit blocks comments whose line vanished.

**Acceptance Scenarios**:

1. **Given** I submitted a review before and the PR head has moved since, **When** I open the run panel, **Then** it offers **Only changes since my last review** as the default and **Whole PR** as the alternative, and says which commit my last review was on.
2. **Given** I choose changes since my last review, **When** the review runs, **Then** findings may only point at lines changed after that commit, and the Files changed view shows which part is being reviewed.
3. **Given** my last review's commit no longer exists on the PR (for example after a force-push), **When** I open the panel, **Then** the app says so and offers only the whole PR.
4. **Given** I have never reviewed this PR, **When** I open the panel, **Then** the choice is not shown and the whole PR is reviewed.
5. **Given** the PR head changed after my last AI run, **When** I open the PR, **Then** every finding from that run is marked possibly out of date, the panel offers a re-run, and nothing is changed or removed automatically.
6. **Given** a draft already holds findings, **When** I run the review again, **Then** I choose to **keep the earlier findings** or to **start the AI part over**; my own comments and any finding I edited are never removed, and a new finding at the same file, line and rule as an existing or deleted one is not added again.
7. **Given** a comment's line is gone in the current diff, **When** I look at it, **Then** it is marked as not anchored, shown in the side panel, and cannot be submitted until I re-anchor or drop it.

---

### User Story 6 - Self-review my own PR before asking for review (Priority: P2)

As an author, on my own PR the run panel offers **Self-review** instead of Review with AI: the same run, but its findings are only for me. They appear inline on my diff, are never part of a review, and cannot be submitted. I can dismiss a finding (with the same one-click reasons) or turn it into a rule.

**Why this priority**: It catches problems before a teammate sees them, using the same engine and rules. It adds little new surface because it reuses User Story 1, so it follows the review flow.

**Independent Test**: On a fixture PR authored by me, run Self-review against a recorded answer and check that findings appear inline marked "self-review, not posted", that no Submit review control or add-comment-to-GitHub path exists on the PR, that dismissing one with a reason is remembered after a restart, and that no write request reached GitHub.

**Acceptance Scenarios**:

1. **Given** an open PR that I authored, **When** I open the run panel, **Then** it offers **Self-review** and does not offer Review with AI.
2. **Given** I run Self-review, **When** it finishes, **Then** findings appear inline in the same boxes as in User Story 1, clearly marked as only for me and never posted.
3. **Given** self-review findings, **When** I look anywhere on my own PR, **Then** there is no Submit review, no verdict and no control that sends a finding to GitHub.
4. **Given** a self-review finding, **When** I dismiss it, **Then** I may pick one of the four reasons in one click; it moves to a dismissed list, can be restored, and is remembered after a restart.
5. **Given** the PR head moves after a self-review, **When** I open the PR, **Then** the findings are marked possibly out of date and a re-run is offered.
6. **Given** a PR I authored and a PR I did not, **When** I compare the panels, **Then** the same model, rule set and instruction controls appear in both, and only the button and its consequences differ.

---

### User Story 7 - Turn a comment into a rule (Priority: P3)

As a reviewer, on any comment box (an AI finding, my own comment, or one that came from my GitHub pending review) I choose **Save as rule**. The rule form from Setup opens with the title, rationale and severity filled from that comment, I choose the rule set to put it in (or create one), adjust, and save. The draft comment is unchanged.

**Why this priority**: It closes the loop between reviewing and my rule library, but the review works without it.

**Independent Test**: On a draft with one AI finding and one own comment, use Save as rule on each, choose a set, edit the prefilled fields, save, and check in Setup → Rule sets that two new rules exist with the edited values, linked to nothing else, and that the draft comments are unchanged.

**Acceptance Scenarios**:

1. **Given** a comment box, **When** I choose **Save as rule**, **Then** the rule form opens prefilled with a title, a rationale taken from the comment text and the finding's severity (or none for my own comment, which I must choose).
2. **Given** the form, **When** I choose a rule set, **Then** I can pick any of my rule sets or create a new one; nothing is saved until I confirm.
3. **Given** the same limits as Setup, **When** the prefilled text exceeds a limit or the title duplicates a rule in the chosen set, **Then** the form says so and saves nothing until I fix it.
4. **Given** the rule is saved, **When** I return to the draft, **Then** the comment box is unchanged and the app tells me the rule was added to which set.
5. **Given** I cancel the form, **When** I return to the draft, **Then** nothing was created.

---

### User Story 8 - Work the review from the keyboard (Priority: P3)

As a reviewer who goes through many findings, I move with the keyboard: next and previous finding, edit, delete, restore, and `?` to list the shortcuts. Every action stays reachable by mouse too.

**Why this priority**: It speeds up the daily loop but every action already works by mouse.

**Independent Test**: In a draft of five findings, using only the keyboard, step through all findings forwards and backwards, edit one, delete one with a reason, restore it, open the shortcut list with `?`, and check that focus is always visible and that typing inside a text box never triggers a shortcut.

**Acceptance Scenarios**:

1. **Given** the draft is shown, **When** I press the next or previous shortcut, **Then** focus and scroll move to the next or previous comment box, and past the last or first the app says so without wrapping silently.
2. **Given** a finding has focus, **When** I press the edit or delete shortcut, **Then** the same action as the button happens, including the reason choice on delete.
3. **Given** I press `?`, **When** the list opens, **Then** it shows every shortcut available on this screen, and closing it returns focus where it was.
4. **Given** I am typing in a text box, **When** I press a shortcut key, **Then** it is typed as text and no action runs.
5. **Given** a user who does not use the keyboard shortcuts, **When** they use the screen, **Then** every action is available through visible controls with accessible names.
6. **Given** I am anywhere in the files of a PR with AI comments, **When** I press the next or previous AI comment button beside the tabs, **Then** the nearest AI comment in that direction comes into view with its line of code, and the row shows its number out of the total.

---

### Edge Cases

- **Large PR**: a PR too large for one run is reviewed in batches by file; the panel shows progress per batch, I can cancel, findings from finished batches stay in the draft, and a failed batch is named and can be retried alone.
- **Copilot CLI unavailable**, too old, not signed in or timed out: a clear message that names the cause and links to Setup → Connections; nothing is written to the draft; the draft I already have is untouched.
- **App started in the background at Windows sign-in**: Copilot CLI may not be found or signed in under that session; the run panel reports it like any unavailable CLI instead of failing silently.
- **Another run on the same PR** is already in progress (for example in a second tab): the second start is refused with an explanation, never queued.
- **The review run changed files** in the worktree: the run is treated as failed, the change is undone, the reason is shown, and no finding is saved.
- **A finding points at a line that is not in the diff** (for example an unchanged line): it is dropped, never shown as a line comment, and counted in the notice with the other dropped findings; the rest of the answer is kept. If every finding is dropped, the run is reported as having found nothing usable.
- **A finding quotes injected instructions or markup from the PR** (a PR title, a code comment or a rule text carrying instructions): it is shown as plain text, never as active markup, and never makes the app do anything beyond proposing a comment.
- **PR fork**: reviewing works normally, since the review writes nothing to the fork; the run uses the PR's own head commit.
- **PR is a draft**: reviewing works; the draft label stays visible.
- **PR merged or closed** while I work: the app says so and disables run and submit. If the draft holds unsent comments, it is kept read-only (text selectable and copyable, nothing sendable) in a **Drafts of closed PRs** list reachable from the inbox, with a **Discard** action; it is removed when I discard it or 30 days after the PR closed. A draft with no unsent comments is removed with the rest of the PR's local data (D18).
- **GitHub unreachable**: the draft stays readable and editable; running a review and submitting need GitHub and say so.
- **Rate limit** during submit or while loading the diff: the reason and when to try again are shown; the draft is untouched.
- **My access lost** (for example the token no longer has `repo`): submit is refused with a pointer to Setup → Connections; the draft is untouched.
- **Duplicate of an existing thread**: a finding that repeats a comment another reviewer already left on the same lines is marked "similar thread exists" with a link to it, and I decide.
- **Very long comment text** beyond GitHub's limit: refused when saving, naming the limit.
- **Suggestion on a range the right side does not contain** (a deleted line, or lines in different hunks): refused, with the reason.
- **Same file and line used by several comments**: all are kept and shown in the order they were added; a submit posts all.
- **Pending review changed on GitHub while I edit** (comments added or removed on github.com): the app says that the GitHub pending review differs from what was loaded and shows the difference before submit; the confirm step uses what GitHub holds at that moment.
- **Deleting my last comment on a draft that held a pending review**: the draft is then empty; submit offers only Approve, and the confirm step still says that the GitHub pending review will be replaced.

## Experience & Feel *(mandatory)*

- **Audience**: Me and teammates who run their own copy: developers and QA engineers who review PRs daily, often right before a stand-up, and who know their own conventions well. Sessions are short and task-focused.
- **Intended emotional tone**: Calm, exact and in control. The AI is a quiet assistant whose suggestions I can wave away without guilt; every box shows who wrote it. Submitting feels like signing a letter I have read in full: deliberate, previewed, never hurried. No celebration noise, no alarm unless something is genuinely wrong.
- **Reference sites**: GitHub's own Files changed review experience for the layout of comment boxes and the "Suggested change" block (already mirrored by feature 004). Stay consistent with the locked design system from feature 002. Hairline is not used on any screen this feature adds, except possibly an empty state if one is needed, and then at most one figure (constitution V).

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**:
  - **Submit review** posts one pull request review (comments, verdict, summary) to GitHub, only after I confirm in the Submit confirm step.
  - **Replace pending review** deletes my GitHub pending review on that PR, only as part of the same confirmed submit, and only when one exists.
  - **Prepare the PR's worktree** clones the repository into my repos folder if missing (a read from GitHub), fetches, and creates a detached worktree inside my clone's `.git` surroundings; it never changes my own checkout. It starts only when I press Review with AI or Self-review.
  - Everything else (draft edits, deletions, reasons, own comments, Save as rule) writes only to the local database.
- **Preview shown before each write**: Submit shows every comment with file, line or range, side, the exact text and suggested change that GitHub will receive, the verdict, the summary, how many deleted comments are left out, and whether a pending review will be replaced. The worktree step shows the repository, the folder and the head commit, and shows progress while cloning.
- **AI proposals**: Copilot CLI proposes findings with a draft comment and an optional suggested change. Every finding is a proposal in a local draft. Nothing is auto-posted, auto-applied or auto-resolved, and nothing is posted unless it is in the Submit confirm step that I confirm. A draft summary is also a proposal that I can edit or empty.
- **Audit log entry**: Every write is recorded locally with what, where, when and source. A submitted review records the repository, PR number, review link, verdict, number of comments by source (AI finding, mine, from GitHub pending review), whether it replaced a pending review, the run it came from (model, Copilot CLI version and path, head commit) and the time. Worktree creation and clone are recorded with the audit fields of the feature 005 decision record. Per-finding outcomes (posted, deleted with reason, edited or not, rule) are kept locally for the rule stats and metrics of feature 009.
- **Copilot CLI scope**: Run under constitution XII and the 005 decision record: one resolved Copilot executable (path and version recorded), review tool allowlist (read only: view, search, list files), no shell and no URL access, argument arrays only, a time limit (10 minutes by default, 20 at most) and an idle limit, a clean detached worktree of the PR head, never my checkout, no trust or allow-all flags, the worktree's own Copilot configuration never trusted, and an environment scrubbed of GitHub and Copilot credential variables. The answer is requested in a structured format and validated against a schema, then every file path and every line is checked against the PR's actual diff; findings that fail the check are dropped, and nothing unchecked reaches the screen. One run per PR at a time. The prompt tells the AI to comment only on changed lines.
- **Untrusted input**: PR title, description, commit messages, code, existing comments, file paths, rule text and my instruction all reach the prompt as data and are treated as prompt-injection-aware. Copilot's output (comment text, explanations, suggested changes) is untrusted too and is shown as plain text or as safe formatting only, never as active markup, and paths are never used before they are checked against the diff.
- **GitHub scopes needed**: `repo` only: read the PR and its diff, list my reviews and pending review, create a review with line comments, delete my pending review. `read:org` is already in use for review requests. No new scope.
- **Failure handling**: Rate limit, lost access, a position GitHub rejects, a network error or an unknown outcome: plain message, nothing posted twice, the local draft kept until GitHub accepts. A PR that moved since the AI ran: findings marked possibly out of date, a re-run offered, comments without a line blocked from submit. Copilot CLI missing, too old, signed out, timed out, producing invalid output or changing files: a message with the cause, nothing saved to the draft, nothing posted. Database unavailable: the Setup "service down" help.

## Requirements *(mandatory)*

### Functional Requirements

**Run panel and Review with AI**

- **FR-001**: The PR detail view MUST show an AI run panel on every open PR with a model choice, the applicable rule sets, an optional instruction and one action button: **Review with AI** on a PR I did not author, **Self-review** on a PR I authored. No control for resolving comments (feature 008) is shown.
- **FR-002**: The model choice MUST offer only the models ticked in Setup → Models, pre-select the Review default, and never offer a model Copilot no longer lists. If no usable model exists, the action MUST be disabled with the reason and a link to Setup → Models.
- **FR-003**: The rule sets MUST be those the Effective rules preview lists for this repository, pre-ticked, and I MUST be able to untick any and tick other enabled ones for this run. When no rule set is ticked, the run MUST go ahead with general good practice and the panel and the findings MUST say that no rules were applied.
- **FR-004**: The instruction MUST be optional, length-limited and sent to the AI only as data. I MUST be able to limit a review to selected files of the PR.
- **FR-005**: Before running, the app MUST check what the run needs (a working Copilot CLI, the repos folder, a model) and, when something is missing, MUST disable the action and name the missing item with a link to the Setup section that fixes it.
- **FR-006**: Starting a run MUST prepare the PR's worktree as described in product 6.1.1, show its stages and progress, allow cancel, refuse a second run on the same PR, and never touch my own checkout.
- **FR-007**: A run MUST be bounded by a time limit and MUST stop and report when it exceeds it; a run that changes any file in the worktree MUST be treated as failed, undone and reported.
- **FR-008**: A large PR MUST be reviewed in batches by file with visible progress and cancel; findings from completed batches MUST stay in the draft after a cancel or a later failure, and a failed batch MUST be nameable and retryable alone.

**Findings**

- **FR-009**: Each finding MUST have a file, a line or line range, a side (left or right of the diff), a severity (blocker, major, minor or nit), the rule it is based on or "general practice", a short explanation, a draft comment text and optionally a suggested change.
- **FR-010**: A finding MUST be shown only if its file is in the PR's diff and its whole line range lies on lines present in the diff on the stated side. A finding that violates this MUST be dropped and the other findings kept; the notice MUST state how many were dropped and list them (file, line). An answer that cannot be read or fails its structure check MUST NOT reach the draft at all, with the reason shown.
- **FR-011**: A finding's rule MUST be one of the rules applied to the run or "general practice"; a finding that names another rule MUST be shown as "general practice".
- **FR-012**: Findings MUST appear inline in the Files changed view as comment boxes under their lines, in the same place and form as GitHub shows review comments, showing severity (not by color alone), rule, explanation, comment text and any suggested change as GitHub's "Suggested change" diff. A side panel MUST list all comments in the draft for jumping.
- **FR-013**: AI findings, comments I wrote, comments from my GitHub pending review, and comments by other reviewers MUST be visually distinct and each labelled with its source.
- **FR-014**: A finding that repeats a thread another reviewer already left on the same lines MUST be marked with a link to that thread, without being removed.
- **FR-015**: An AI run MUST NOT send, post or change anything on GitHub.

**Draft review**

- **FR-016**: All findings, my own comments and pending-review comments of one PR MUST form one local draft review that is saved as I work, survives closing the browser and restarting the app, and never leaves the machine until I submit. When the PR is merged or closed, a draft with unsent comments MUST be kept read-only and non-submittable until I discard it or 30 days after the PR closed, while the PR's other local data is removed as D18 says.
- **FR-017**: I MUST be able to edit a comment's text and suggested change in place, and the box MUST show that I edited it; unsaved edits MUST be protected by a keep-or-discard prompt on leaving.
- **FR-018**: I MUST be able to delete any comment; on delete I MUST be offered the reasons **wrong**, **not relevant**, **duplicate** and **too minor** in one click, and MAY skip the choice. A deleted comment MUST be restorable until the review is submitted and MUST be restored with its edits.
- **FR-019**: I MUST be able to add my own comment on any line of the diff, or on a selected range, on either side, with optional suggested change, and an empty comment MUST be refused.
- **FR-020**: A suggested change MUST be accepted only on added or changed lines of the right side, and MUST be sent as a GitHub suggestion block.
- **FR-021**: Every comment MUST be checked against GitHub's comment length limit when saved.
- **FR-022**: Each comment MUST know the commit it was anchored to. When the PR head moves, comments from earlier runs MUST be marked possibly out of date, and a comment whose line is no longer in the current diff MUST be marked not anchored, shown in the side panel, and blocked from submit until re-anchored to another line of the current diff or dropped.
- **FR-023**: A new run on a PR that has a draft MUST ask whether to keep the earlier findings or start the AI part over; it MUST never remove my own comments, pending-review comments, or findings I edited, and MUST NOT add a finding at the same file, line and rule as an existing or deleted one. When the earlier findings are kept, the run MUST show the model the draft's comments and the deleted ones with their reason, so it does not report them again; starting over MUST show it none.

**Submit**

- **FR-024**: **Submit review** MUST open a confirm step that lists every comment to be posted with the exact text GitHub will receive (line breaks kept, a suggested change shown as GitHub's "Suggested change"), the verdict, the summary, how many deleted comments are left out, and whether a pending review will be replaced. Nothing MUST be sent before I confirm there.
- **FR-025**: The verdicts MUST be **Comment**, **Approve** and **Request changes**, with Comment as the default; Request changes MUST require a summary or at least one comment; with no comments only Approve (with an optional summary) MUST be allowed.
- **FR-026**: I MUST be able to ask the app to draft a summary from the comments; the draft MUST be a proposal I can edit or empty and MUST NOT be sent by drafting.
- **FR-027**: Before sending, the app MUST validate every comment's file, line and side against the current diff of the PR, fetched at that moment, and MUST refuse to send while any comment fails, naming each one.
- **FR-028**: Confirming MUST post all comments, the verdict and the summary to GitHub as one review in a single request, MUST be impossible to trigger twice at once, and MUST add no footer, signature or label to the text.
- **FR-029**: The local draft MUST be kept until GitHub accepts the review. On acceptance the draft MUST be marked submitted with a link to the review; on refusal the app MUST say why and leave the draft unchanged.
- **FR-030**: When the outcome of a submit is unknown, the app MUST check GitHub for the review before allowing another submit, so a review is never posted twice.
- **FR-031**: If I have a GitHub pending review on the PR, its comments MUST be loaded into the draft, marked "from GitHub pending review", and handled like any other comment; the confirm step MUST say that it will be replaced, and the app MUST delete it only as part of the confirmed submit, after which the full draft is posted as one review.
- **FR-032**: Rate limits, lost access and network errors MUST produce a plain message and never lose or duplicate anything.

**Re-review and self-review**

- **FR-033**: When I have reviewed the PR before and the head has moved since, the panel MUST offer **Only changes since my last review** (the default) and **Whole PR**, and a run limited to the former MUST produce findings only on lines changed after the commit of my last review. When that commit is no longer available, only the whole PR MUST be offered with an explanation.
- **FR-034**: Self-review MUST run the same review but its findings MUST be marked as for me only, and no control on my own PR MUST be able to send a finding, a comment or a review to GitHub. I MUST be able to dismiss a self-review finding with the same reasons and restore it, and its dismissals MUST persist.
- **FR-035**: The app MUST NOT show **Fix with AI** (feature 008) on self-review findings.

**Save as rule and shortcuts**

- **FR-036**: Every comment box MUST offer **Save as rule**, which opens the Setup rule form prefilled with a title, the comment text as rationale and the finding's severity, lets me choose any of my rule sets or create one, enforces the same limits and uniqueness as Setup, and creates a rule only after I confirm; the draft comment MUST remain unchanged.
- **FR-037**: The review screen MUST offer keyboard shortcuts for next and previous comment, edit, delete and restore, plus `?` to list them; shortcuts MUST NOT fire while a text field has focus, and every action MUST also be available through a visible control with an accessible name. While the draft has AI comments, the sticky row of the tabs MUST show previous and next buttons for them on Files changed, with the position and the total. A step, by key or button, MUST start from the comment I am at while it is on screen and otherwise from what is on screen, and MUST open a closed file that holds the target.

**Records, privacy and docs**

- **FR-038**: Every submitted review, every deleted pending review and every worktree or clone created by this feature MUST be recorded locally with what, where, when and source (run, model, head commit), in the form the Activity log of feature 009 will read.
- **FR-039**: For each finding the app MUST keep locally its rule, severity, whether I edited it, and its outcome (posted, deleted with reason, dismissed, left unposted), so feature 009 can compute rule stats and the success metrics, without any data leaving the machine.
- **FR-040**: Comment text, explanations, suggested changes, rule text and my instruction MUST be shown as plain text or safe formatting only, never as active markup, and AI answers MUST be validated before reaching the screen.
- **FR-041**: `docs/product.md` MUST be updated in the same pull request wherever this feature settles something it describes (for example the Defaults section, the exception to D18 for drafts of closed PRs, and re-run behaviour), and the decision recorded in section 10.

### Key Entities *(include if feature involves data)*

- **Review run**: One Copilot CLI review of one PR at one head commit, for me or as a self-review. Has the model, the rule sets used, the instruction, the files scope, the range reviewed (whole PR or since my last review), the head commit, the stages and result, and the audit fields of the 005 decision record.
- **Finding**: One issue produced by a run: file, line or range, side, severity, rule or "general practice", explanation, draft comment, optional suggested change. Belongs to one run.
- **Draft review**: My local, unsent review of one PR: the set of draft comments, the chosen verdict and summary in progress, and its state (open, submitted, or kept read-only after the PR closed); each comment in it knows the commit it was anchored to. One per PR per person; a self-review has its own findings list and is never submittable.
- **Draft comment**: One comment in the draft. Source is AI finding, written by me, or from GitHub pending review. Has file, line or range, side, text, optional suggested change, an edited mark, a state (active, deleted, not anchored, possibly out of date) and, when deleted, an optional reason.
- **Delete reason**: One of wrong, not relevant, duplicate or too minor, stored with a deleted or dismissed comment.
- **Submission**: The record of one submitted review: verdict, summary, comments posted by source, whether it replaced a pending review, the link on GitHub, the run it came from and the time. Feeds the Activity log (feature 009).
- **Last-review marker**: The commit of my previous submitted review on the PR, read from GitHub, used for "only changes since my last review".
- **Finding outcome**: The kept record of what became of each finding (posted, deleted with reason, dismissed, left unposted, edited or not), used by feature 009.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For a small PR (up to 10 changed files), the first findings are visible on the code within 2 minutes of pressing Review with AI on a machine where the repository is already cloned; progress is visible throughout.
- **SC-002**: A reviewer can go from pressing Review with AI to a submitted review for a PR with 3 to 5 findings in a median of 10 minutes or less, as in the product's goal for this flow.
- **SC-003**: 0 requests that write reach GitHub before the Submit confirm, and 0 reach GitHub during any run, edit, delete, restore, add, Save as rule or self-review, verified in tests.
- **SC-004**: In 100% of the tested cases (including head commits that move between run and submit, ranges, left and right sides, and a pending review), every posted comment lands on the line shown in the preview, and no comment is sent for a line missing from the current diff.
- **SC-005**: In 100% of the tested failure cases (rate limit, refused position, lost access, network error, unknown outcome, closing the app), the draft is intact and no review is posted twice.
- **SC-006**: After closing and reopening the app, 100% of draft items (findings, edits, deletions with reasons, own comments, pending-review comments) are present.
- **SC-007**: Every finding names its rule or says "general practice", and in real use at least 70% reference one of my rules (product success metric).
- **SC-008**: Every action in the review flow is reachable by keyboard, focus is always visible, and a user can step through ten findings and edit, delete and restore one using only the keyboard.
- **SC-009**: In 100% of tested hostile inputs (injected instructions in PR text, comment text with markup, paths outside the diff), no active markup reaches the screen, no finding is placed outside the diff, and nothing is written beyond a proposed draft comment.
- **SC-010**: No run ever changes my own checkout, and a run that changes any file in the worktree is reported and its changes undone, verified in tests.
- **SC-011**: The new and changed screens pass the project's accessibility, responsive (375, 768 and 1280 px) and aesthetic gates with zero failures.

## Assumptions

- This feature changes the PR detail view of feature 004 (adds the run panel, inline draft boxes, the side panel for findings, and Submit review) and uses the data of feature 006 (rule sets that apply to a repository, ticked models, the Review default). It does not change those features' behaviour.
- Feature 008 (Resolve with AI, Fix with AI, Open in VS Code) is out of scope and no control for it is shown (it became feature 009 when the design refresh took number 008, D23, and is specified in `specs/009-resolve-comments-flow/`, which also supersedes FR-035 for the AI findings of a self-review); "approve" in the product's keyboard list belongs to 008's proposals, because a review draft has no per-finding approval step (every active comment is posted when I confirm the submit).
- Draft comment text is shown as plain text with line breaks kept and any suggestion block shown as a "Suggested change"; the app does not render full Markdown for drafts (the Markdown renderer stays on the server, as in feature 004), so the preview guarantees the exact text sent, not GitHub's rendering of it. Posted text is exactly the comment and any suggestion block as previewed. Severity and rule appear only in the app; nothing is appended (product decision D13).
- The Setup **Defaults** section (default verdict, "also resolve" pre-tick, language of AI drafts) is not built by any roadmap feature so far; until it exists the verdict defaults to Comment and drafts are in English, and a different language can be asked for in the Instruction field.
- Every active comment in the draft is posted when I confirm; there is no separate per-comment "approve". A comment I do not want is deleted.
- A draft is one per PR; a self-review's findings are kept apart and can never be submitted.
- The Review run uses the read-only tool allowlist from the 005 decision record. That record rejects a whole answer on the first bad item; this feature changes that for findings outside the diff (they are dropped one by one, see the clarification of 2026-12-14), so planning MUST amend the decision record and its output validation, while a structurally invalid answer still fails as a whole.
- The size at which a PR is split into batches, and the length limits of the instruction and of comment text beyond GitHub's own limit, are chosen in planning and shown in the UI.
- Where the **Drafts of closed PRs** list sits in the inbox, and how the 30 days are counted when the app is off, are planning choices; the 30 days start when the app first sees the PR closed.
- "My last review" means my latest submitted review on the PR, read from GitHub; pending reviews do not count as a previous review.
- The "similar thread exists" mark compares file and overlapping lines only, not meaning, and starts no AI run.
- A draft summary is produced from the comment texts without an extra AI run; making it with Copilot CLI is a planning choice, and if so it follows the same safety rules and is a proposal only.
- The 005 decision record lists two things not yet proven that this feature's planning must settle first: that the integration runs inside the app's server process and when the app starts at Windows sign-in, and the behaviour on a very large PR.
- Depends on features 004 (PR detail with threads inline, viewed and done marks), 005 (Copilot CLI integration, worktrees, output validation) and 006 (rule sets and models); all are merged.
- Live checks during development use only the draft test repository named in `docs/test-repository.md`; automated tests use fixtures and local repositories only (constitution XV).
