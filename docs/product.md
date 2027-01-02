# GithubSanctum — Product Brief

> Reference for every feature spec. This document describes **what** the product does and **why**.
> Technology and engineering rules live in [`.specify/memory/constitution.md`](../.specify/memory/constitution.md);
> each feature's design lives in `specs/<NNN>-<name>/`. When a feature changes a flow, scope or
> roadmap item described here, update this file in the same pull request.

## 1. Summary

GithubSanctum is a local-first desktop app for Windows that runs on the developer's own machine and
gives them one place to handle every pull request they are involved in:

- **My PRs** — read reviewers' comments, let GitHub Copilot CLI propose fixes, approve them, commit
  and push the fix to the PR and answer the reviewer, without leaving the app.
- **PRs awaiting my review** — read the changes, let Copilot CLI review them against my own
  review rules, pick the findings worth raising, and post them as a proper GitHub review with
  comments on the exact lines.
- **Rules** — maintain my own review rule sets that the AI uses (each user sets up their own).

The AI never acts on its own. Every change to code, git or GitHub is a proposal that I preview and
explicitly confirm.

## 2. Problem

- Addressing review feedback is repetitive: open the comment, find the code, make a small change,
  commit, push, go back to GitHub, reply "done", resolve the thread — for every comment.
- Reviewing others' PRs well takes time, and the conventions I care about live in my head or in
  long wiki pages that nobody re-reads while reviewing. Reviews end up inconsistent.
- AI assistants can help with both, but used naively they either produce noise or act without
  enough oversight (pushing code, posting comments) for something that represents me publicly.

## 3. Users and context

- **Primary user (v1):** me — a single developer/QA engineer who both authors PRs and reviews
  teammates' PRs on GitHub, already signed in to GitHub, git and Copilot CLI on my machine.
- **Other users:** each teammate who wants it installs their own copy from one installer file, enters
  **their own** keys and sets up **their own** rules;
  nothing is shared between users in v1. Teammates otherwise only **receive** the replies and
  review comments the app posts on my behalf.
- **Context of use:** daily, several sessions a day, often in between other work. Sessions are
  short and task-focused: "clear the comments on my PR", "review this PR before standup".

## 4. Product principles

1. **I am always the one who acts.** The AI proposes; I approve, edit or discard. Nothing is
   pushed, committed, commented, replied to or resolved without an explicit confirm that shows
   exactly what will happen.
2. **What is on GitHub, what the AI suggests, and what I wrote are always visually distinct.**
3. **Precise over plentiful.** Fewer, well-anchored, rule-backed findings beat a long list of
   generic remarks. Every AI finding says which rule it comes from.
4. **Never lose work, never surprise the team.** AI runs happen in a separate worktree per PR,
   never in the checkout I am working in, so my branch and uncommitted changes are never touched;
   pushes go only to the PR's own branch and are rejected if that branch moved meanwhile; nothing
   is force-pushed.
5. **Stays honest about staleness.** If the PR changed since the AI looked at it, the app says so
   and offers to re-run instead of posting against an outdated diff.

## 5. Glossary

| Term | Meaning |
|---|---|
| PR | A GitHub pull request. |
| Review thread | A conversation anchored to a file/line in a PR, started by a review comment; can be resolved. |
| Finding | One issue the AI found while reviewing a PR, anchored to a file/line, linked to a rule. |
| Proposal | A suggested code change from the AI for one or more review threads, shown as a diff. |
| Rule | One review guideline (convention, practice, anti-pattern) with a short rationale and examples. |
| Rule set | A named group of my rules, applied to all repositories or only to selected ones. |
| Repos folder | The folder (set on the Setup page) where my local clones live. The app finds a PR's repository there by its remote URL, or clones it there if missing. |
| Worktree | A temporary, separate checkout of the PR's head commit created from the clone in the repos folder (`git worktree`), one per PR. Copilot CLI works only there; my own checkout of that clone is never switched or modified. |
| Activity log | The local record of every write action the app performed. |

## 6. Functional areas and flows

### 6.0 Install and first start

- One installer file for Windows. Reading and reviewing PRs needs nothing else on the machine; Git is
  needed to fix code and push, and Git and Copilot CLI for AI runs. Setup → Connections says what is
  missing.
- The installer lets me choose the **data folder** (database, backups, logs, saved keys). It shows a
  default in my Windows profile that I can keep or change. An update keeps the folder I chose. The path
  must have no accented letters, because the database cannot use such a path.
- On the first start the app creates its database in that folder, then asks for my
  keys: **GitHub** (needed for the inbox), **Jira** and **Zephyr** (optional). I can skip any of them
  and fill them in later in Setup.
- Closing the window keeps the app in the notification area so the daily fetch still runs; **Quit**
  there stops it, and asks first when an AI run or a push is in progress. The app starts at sign-in
  without its window; Setup → Schedule switches that off.
- A new version is installed over the old one and keeps my data and keys.

### 6.1 PR inbox (home)

Two lists, switchable as tabs:

- **My PRs** — open PRs I authored.
- **Awaiting my review** — open PRs where my review (or a team I belong to) is requested, or that
  are assigned to me (and I did not author), plus
  (setting, default on) PRs I already reviewed that got new commits after my last review, labelled
  **New changes since my review** — GitHub drops my review request once I submit, so without
  this they would disappear.

Each row shows: repository, PR number and title, author (for review list), branch, draft state,
CI status, review state (approved / changes requested / pending), number of **unresolved
threads** (My PRs) or files changed / lines added-removed (review list), and last updated time.
A **new** badge shows what changed since I last opened that PR: new comments, new commits, new
reviews. Draft PRs are shown with a **Draft** label; a filter hides them.

Behaviour:
- Filter by repository, search by title/number, sort by last updated.
- Which repositories appear follows the **repository scope** setting (6.4); by default **all**
  repositories I am involved in are shown.
- **Daily fetch at 06:00** (local time, configurable): the app fetches the state of every PR in
  both lists, so the inbox is ready when I start work. Fetch is read-only; it never starts an AI
  run. The app runs in the background and starts when I sign in to Windows; if the machine was
  off or asleep at fetch time, it fetches as soon as it starts again. Plus a manual **Refresh**
  button. Always show when data was last fetched.
- **Windows notification** after the daily fetch when something is new (review requests, new
  comments or reviews on my PRs), with counts only; clicking it opens the inbox. Can be turned off
  in Setup → Schedule.
- Open a PR in the app, or open it on GitHub in the browser.
- Empty states explain why a list is empty (nothing open, all repositories hidden or none selected, not connected).

### 6.1.1 PR detail and AI run panel (common to 6.2 and 6.3)

Clicking a PR opens a view laid out **the way GitHub shows a PR** — a **Conversation** tab
(description, timeline, general comments, reviews) and a **Files changed** tab (diff with review
threads inline) — so nothing has to be relearned. It uses the app's own design system, not
GitHub's styling.

What the app adds is an **AI run panel**:
- **Model** — pick the model Copilot CLI will use for this run (default from the Setup page).
- **Rule sets** — the rule sets that apply to this repository, pre-ticked, toggleable for this run.
- **Instruction** — optional short focus ("security only", "keep the public API unchanged").
- One action button: **Review with AI** on a PR awaiting my review (6.3), **Resolve with AI** on
  my PR (6.2).

**Where the AI works.** Before either run, the app prepares the PR's worktree: find the repository
in the repos folder by remote URL (clone it there if missing) → `git fetch` → create a worktree
at the PR's current head commit, detached, outside my own checkout. If the head commit has not
changed since the last run, the existing worktree is reused. Copilot CLI sees the **whole
repository** in that worktree, not just the changed files. An **Open in VS Code** button opens the
worktree, so I can also change code by hand; my edits show up in the same preview as the AI's.

**What the app adds to my clone.** My checkout (branch, index, files, local branches) is never
touched. Inside the clone's `.git` the app adds a hidden ref `refs/sanctum/pr/<n>` per PR, the
worktree's registration and, after a push, the remote-tracking ref of the pushed branch. The
worktree's own Copilot configuration (instructions, hooks, MCP servers, skills) is never trusted,
and Copilot CLI is never started with trust or allow-all flags. Keep the repos folder path short:
on Windows a worktree path longer than about 200 characters is refused.

**Keyboard shortcuts** for the preview: next / previous finding or thread, edit, delete, approve;
`?` lists them. Every action stays reachable by mouse.

Every run follows the same rhythm: **AI runs → preview of everything it proposes, inline where it
applies → I edit, delete or add → I approve → only then is anything sent to GitHub.**

### 6.2 My PRs — resolving review comments

**PR detail view**
- Header: title, branches, CI status, review state, link to GitHub.
- Review threads are shown **inline in the code, like GitHub**: each thread is a comment box
  under the line it refers to, with the full conversation and its state (unresolved / resolved /
  outdated). A side panel lists threads for quick jumping; filter unresolved only (default) or all.
- **General comments** — PR conversation comments and the summary text of submitted reviews,
  which are not tied to a line — are listed in a "General" section above the diff and in the side
  panel. GitHub cannot resolve them, so the app keeps a local **done** mark for each (never sent
  to GitHub); the "unresolved" filter hides the ones marked done.
- The AI proposal for a thread (6.2 flow, step 3) appears **inside that thread's box** as a small
  diff with Approve / Reject / Edit / Regenerate, so I handle each comment where it lives in the
  code.

**Flow: Resolve with AI**
1. I select one or several threads and/or general comments, set model, rule sets and instruction
   in the AI run panel (6.1.1), and press **Resolve with AI**.
2. The app prepares the PR's worktree (6.1.1, "Where the AI works").
3. Copilot CLI receives the thread(s), the relevant code, and the applicable rules, and returns a
   **proposal** per thread: a diff plus a one-paragraph explanation. If it thinks no code change is
   needed, it says so and drafts a reply explaining why.
4. I review each proposal and can **approve**, **reject**, **edit the diff**, or **regenerate**
   with extra instructions. A run starts only on a worktree without changes of mine; **Back to
   proposals** takes the applied ones out again (D25).
5. Approved proposals are applied in the worktree. The app shows the combined diff.
6. The app asks: **Commit and push?** All approved changes go into **one commit**. It shows the commit message (drafted, editable), the target
   branch, and the files changed. I confirm or cancel. On confirm the app commits in the worktree
   and pushes to the PR's head branch (normal push, never forced); if the branch has moved, the
   push is rejected. Cancel keeps the changes in the worktree so I can come back.
7. After a successful push, for each thread the app drafts a **reply** to the reviewer (what was
   changed, with a link to the commit). I can edit each reply and choose per thread whether to
   **also resolve the thread** (a reply that only explains why nothing changed is never pre-ticked). I confirm, and the replies are posted. For a general comment the
   reply is posted as a new PR conversation comment that quotes the original and mentions its
   author, and the comment is marked done locally.
8. Everything that was written to git/GitHub is recorded in the activity log.

**Flow: Self-review before requesting review**
- On my own PR the run panel also offers **Self-review**: the same run as Review with AI (6.3
  steps 1–4), but the findings are only for me and are never posted.
- I can select findings and press **Fix with AI**: they become proposals and continue at step 3
  of Resolve with AI above.

**Edge cases**
- PR updated on GitHub after the proposal was made → warn and offer to refresh the worktree to the
  new head commit and regenerate.
- Push rejected (branch protection, branch moved, no write access) → explain; never force-push.
- PR from a fork → **Resolve with AI** is disabled with an explanation (not supported in v1, see
  D6); reading and replying by hand still work.
- Thread already resolved by someone else meanwhile → skip it and say so.
- Copilot CLI unavailable, not signed in, or timed out → clear message, nothing changed.
- I can always discard the worktree for a PR; it is also removed automatically when the PR is
  merged or closed.
- I have the PR's branch checked out in my own clone → the worktree is detached, so the run still
  works; after the push the app reminds me to pull before I continue on that branch.
- First run on a repository that is not in the repos folder → the app says it will clone it there
  and shows progress; cloning is a read action, no confirm needed.

### 6.3 PRs awaiting my review — AI-assisted review

**PR detail view**
- Description, list of changed files with stats, and a diff viewer (unified/split, per-file
  collapse, mark file as viewed).
- Existing review threads from other reviewers are shown inline so I don't duplicate them.

**Flow: Review with AI**
1. In the AI run panel (6.1.1) I set model, rule sets and instruction, optionally scope the
   review to selected files, and press **Review with AI**. The app prepares the PR's worktree
   (6.1.1), so the AI can read surrounding code, callers and related files, not just the diff.
   If I reviewed this PR before and new commits arrived since, I choose **Only changes since my
   last review** (the default then) or the whole PR.
2. Copilot CLI reviews the diff against those rules and returns **findings**. Each finding has:
   file, line (or line range) and side, severity (blocker / major / minor / nit), the rule it is
   based on, a short explanation, a draft comment text, and optionally a code suggestion. A code
   suggestion is posted as a GitHub ```` ```suggestion ```` block, so the PR author can apply it
   with one click; the preview shows it as GitHub's "Suggested change" diff.
   On a repository where **Linked issues** is on (6.4), the run first loads the Jira issues named by
   the PR, with their comments, linked issues and Zephyr test steps, as files the AI reads when a
   rule asks for it (D24). The panel shows the keys found before the run, and afterwards what was
   loaded, open defects and any issue that failed.
3. Findings appear **inline in the code, the way GitHub shows review comments**: each finding is a
   comment box attached under its line (or line range) in the diff, showing severity, the rule it
   comes from, the explanation, the draft comment text (editable in place) and the optional code
   suggestion. A side panel lists all findings for quick jumping (next / previous finding), but the
   diff is the primary place to work.
4. All findings form a **local draft review**, previewed exactly as the comments would look on
   GitHub. I scroll through the diff and on each box I can **edit** it or **delete** it (deleted
   findings can be restored until submit); on delete I can pick a reason in one click (wrong, not
   relevant, duplicate, too minor). I can also click any line to **add my own comment** in the
   same kind of box. Any comment box has **Save as rule**, which opens a new rule prefilled with
   its text. The draft is saved locally, so closing the app loses nothing, and
   **nothing reaches GitHub at this stage**.
5. When done, **Submit review**: the app shows every comment that will be posted, lets me choose
   the verdict — **Comment**, **Approve**, or **Request changes** — and write an optional summary
   (it can draft one from the comments). Before sending, the app checks that every comment's line
   still exists in the current diff. On confirm, all comments, the verdict and the summary are
   posted to GitHub as **one review** in a single request.
6. Every write is recorded in the activity log.

**Edge cases**
- New commits pushed after the AI review → findings marked possibly stale; offer re-run; comments
  whose line no longer exists cannot be submitted until re-anchored or dropped.
- I already have a pending review on this PR started on github.com (GitHub allows only one per
  person) → its comments are loaded into my local draft, marked "from GitHub pending review", and
  I edit, delete or keep them like any other comment. On **Submit review** the confirm step says
  that the GitHub pending review will be replaced; the app deletes it and posts the full draft as
  one review. The local draft is kept until GitHub accepts the new review, so nothing is lost if
  the submit fails.
- Very large PRs → review in batches by file; show progress; allow cancel; a batch that fails is named and can be
  retried on its own.
- The PR is merged or closed while I hold unsent comments → they are kept read-only in the inbox's **Drafts of
  closed PRs** for up to 30 days, or until I discard them (D20).
- No rule sets apply → the AI still reviews with general good practice, and the UI says that no
  rules were applied.

### 6.4 Setup page

One **Setup** page holds everything I configure, as sections in a side navigation. On first run,
or whenever something required is missing (no GitHub connection, no repos folder), the inbox
empty state links straight to the missing section.

**Rule sets** — my own review rules; each user sets up their own, no shared or team rule set in
v1. These are the rule sets offered in the AI run panel (6.1.1).
- Create, rename, duplicate, delete, enable/disable a rule set.
- Each rule set applies to **all repositories** or only to **selected repositories**; that decides
  which ones are pre-ticked in the run panel for a PR.
- Rule content: title, description/rationale, default severity (blocker, major, minor, nit),
  optional file scope (e.g. only `*.groovy`, only `src/api/**`), and at most one good and one bad
  example per rule.
- Import a rule set from a Markdown file and export it back, so I can reuse it or hand it to a
  teammate manually (sharing itself is not a feature in v1). The file is plain Markdown with a small
  header block and one section per rule, format version 1 (D19); an import shows a preview first and
  never overwrites an existing set.
- **Effective rules preview**: for a chosen repository, show exactly which rules a run would use,
  which sets are left out and why, and flag **duplicates** and **severity conflicts** (same title,
  overlapping file scope). The check compares titles and file scopes only; it does not read meaning
  and starts no AI run (D19).
- **Starter rule sets**, five for Katalon tests, can be added as a starting point and then edited (D29).
  The rules of "Katalon - Align manual with automation script" check the script against the steps, expected
  results and values of the manual test, the notes of its defects, and what the team agreed or left open in the
  comments of the test case and its linked tickets (D28). The other four check the structure of the script, its
  code, its JSON data and the shared keywords. A copy already added does not change when the starter does.
- **Rule stats** (feature 010): per rule, how many findings it produced, how many were posted,
  fixed, deleted (by reason) or not sent, so I can fix or drop noisy rules. A rule is matched by its
  recorded set name and title.

**Models** — which Copilot CLI models I can pick in the run panel.
- The list of models comes from Copilot CLI itself (what my Copilot plan offers), read without
  starting an AI run (`copilot --acp`, no prompt, no premium request, a few seconds); it can also
  contain models of a custom provider and `auto`. I tick the ones to show in the run panel.
- A run always names its model; there is no "CLI default".
- The list is read when the section opens and on **Read again**; the last good list, my ticks and
  my defaults are kept, so a failed read changes nothing. A default is never chosen for me; the
  model Copilot reports as current is offered as a one-click suggestion.
- A default model for **Review** and a default model for **Resolve**.
- If a chosen model is no longer offered by Copilot CLI, it is flagged and the run panel falls
  back to the default.

**Schedule** — time of the daily fetch (default 06:00, local time), whether the app starts at
Windows sign-in (default on), Windows notifications on/off (default on), and when the last fetch
ran and whether it succeeded.

**Repositories**
- **Repository scope**: **All, except hidden** (default — every repository where I author a PR or
  am asked to review; I can hide some) or **Only selected** (I pick repositories or
  organisations; PRs elsewhere are not shown, even review requests).
- **Keep reviewed PRs with new changes** in Awaiting my review (default on).
- The **repos folder** — a folder path on this machine; the app checks that it exists and is
  writable, and lists which repositories in my inbox already have a clone there and which would be
  cloned on first run.
- **Fetch linked Jira issues** per repository (feature 011, D24): default off, locked while Jira is
  not connected.

**Connections** — GitHub API: connected account of the classic token and its scopes, how to
connect when missing (D1). Git: whether clone/push credentials work (via `gh`). Copilot CLI: installed, signed in, version, link to
setup help. **Jira** (feature 011): shows "connected as …" or what is missing; Zephyr values are
optional and only add test steps. GitHub, Jira and Zephyr keys are entered, replaced and removed here
(feature 014, D26); a saved key is never shown again.

**Defaults** — default review verdict, whether "also resolve thread" is pre-ticked (a switch in Repositories, feature 009), and the
**language** of AI-drafted comments and replies (default English, overridable per repository).
Posted text is only the comment itself: no footer or signature.

### 6.5 Activity log

A chronological list of every write action: commits and pushes, posted reviews, replies, resolved
threads, plus what the app did on this machine (clone, worktree, and quick checks from before D27). Each entry shows what,
where (repo/PR/link), when, and which AI proposal or run it came from. Read-only; filterable by
repository and type, 50 at a time. It is **Activity** in the top navigation (feature 010).

## 7. Non-goals for v1

- Hosted / multi-user deployment, accounts, or a shared server.
- Any automatic action: auto-apply, auto-push, auto-post, scheduled reviews.
- Running a repository's own lint or test command (D27).
- Resolve with AI on PRs from forks (see D6).
- Git hosts other than GitHub; GitHub Enterprise Server (may come later).
- Shared or team rule sets, contributing rules via pull requests, or syncing rules between users
  (possible later; import/export Markdown covers manual sharing for now).
- Merging PRs, managing CI, or editing PR metadata (labels, assignees) beyond what the flows need.
- Replacing GitHub's full PR UI; deep links to GitHub cover everything else.

## 8. Success criteria

Measured locally from the activity log and draft history; no telemetry leaves the machine.

| Metric | Target |
|---|---|
| Time to clear a typical PR (3–5 small threads): from opening the PR to the last reply posted | median ≤ 10 minutes (revisit after the first month) |
| Share of AI findings that end up posted | ≥ 50% |
| Posted AI comments unedited or lightly edited | ≥ 70% |
| Findings that reference one of my rules | ≥ 70% |
| Unintended pushes or comments; comments landing on the wrong line | 0 |
| Secrets or tokens in the browser, the repository or the logs | 0 |

## 9. Roadmap

| # | Feature | Intent | Depends on |
|---|---|---|---|
| 001 | Project scaffold | App skeleton, local Postgres, GitHub module skeleton, full quality pipeline in CI. | — |
| 002 | Design foundation | Locked design system (tokens + design.md) suited to a dense, code-centric workbench; mock PR inbox screen. | 001 |
| 003 | GitHub connection + PR inbox | GitHub connection, repository scope setting, the two PR lists (drafts labelled) with daily 06:00 fetch, manual refresh and Windows notification (6.1), app and local database starting at Windows sign-in (D8), Setup page: Connections, Schedule, Repositories (6.4 partial). | 002 |
| 004 | PR detail (read-only) | Conversation / Files changed views, review threads and general comments with their states (6.1.1–6.3 detail views); "new since I last opened" badges in the inbox. | 003 |
| 005 | Copilot CLI spike | Prove non-interactive runs confined to a per-PR worktree (repos folder lookup by remote URL, clone if missing, detached worktree, push `HEAD:<branch>` on Windows), structured output, model selection, timeouts; decide the integration contract (written in `specs/005-copilot-cli-spike/decision-record.md`). | 001 |
| 006 | Setup: rule sets + models | Setup page sections Rule sets (CRUD, per-repo scope, import/export Markdown, effective-rules preview, starter rule sets) and Models (list from Copilot CLI, defaults) (6.4). | 003, 005 |
| 007 | AI review → line comments | Review with AI, findings shown inline on the code as a local draft review (edit / delete / add own), submit as one review (6.3 flow); re-review of changes since my last review; delete reasons; Save as rule; Self-review on my PR (findings only); keyboard shortcuts. | 004, 005, 006 |
| 008 | Design refresh | Whole-app visual refresh (direction "Sky", chosen 2026-12-15): Figtree and JetBrains Mono at reading sizes, black and white with pastel colours, light and dark with an in-app toggle, slim top navigation, and a PR review screen with margin notes and a one-row AI toolbar. Amends the locked tokens and `design.md` (D23). | 002, 004, 007 |
| 009 | Resolve comments flow | Resolve with AI, proposals, apply, one commit and push confirm, replies and resolve (6.2 flow); Fix with AI from self-review findings; Open in VS Code. Built read-only: the AI proposes exact-text edits, the app makes the diffs, the commit and the push (D25). | 004, 005 |
| 010 | Activity log | Full activity log page (6.5); rule stats (6.4); earlier features already record entries. | 007, 009 |
| 011 | Linked issues | Per repository, a Review with AI run also loads the Jira issues named by the PR (their comments, linked issues one step away and Zephyr test steps when present) as files the AI reads when a rule asks for it; Jira connection in Setup (D24). | 007 |
| 012 | Defaults and success metrics | Setup, Defaults (default verdict; language of AI drafts with a per-repository override) and the success metrics of section 8 on the Activity page. Time to clear a PR is counted from the first Resolve run; the last two metrics of section 8 cannot be computed and are not shown. | 007, 009 |
| 013 | Review fixes | Fixes from the architecture review (`REVIEW.md`); no new behaviour. | 012 |
| 014 | Desktop app | One Windows installer; data folder chosen in the installer (default in the user's profile), database created and kept there; GitHub, Jira and Zephyr keys asked for on first start and managed in Setup, Connections; notification area and sign-in start (6.0, D26). | 003, 011 |
| 015 | Desktop UI fixes | Fixes the user asked for after using the desktop app: the code uses the window, comments under their line, a file tree, one look for both AI panels, rule sets in a dropdown, no quick check (D27). | 008, 009, 014 |

## 10. Decisions

| # | Date | Decision |
|---|---|---|
| D1 | 2026-12-10 | **Credentials.** GitHub API calls (inbox, diff, threads, reviews, replies, resolve) use a **classic personal access token** with scopes `repo` (read PRs, post reviews/replies, resolve threads) and `read:org` (review requests to my teams). AI work uses the **`gh` CLI / Copilot CLI** sign-in already on the machine, and clone/fetch/push use the machine's existing git credentials (e.g. `gh` as credential helper); the app never passes a token to the CLIs. The token lives server-side only (gitignored env file), never in the browser, the database or the repository. Features without AI (003, 004) need only the token. |
| D2 | 2026-12-10 | **Repos folder + per-PR worktree** (revised the same day; replaces "no clone, commit through the API"). Inbox and PR detail read from the GitHub API. Both AI flows run in a detached `git worktree` of the PR's head commit, created from my clone in the repos folder (cloned there if missing), so the AI sees the whole repository and my own checkout is never switched. Fixes are committed in the worktree and pushed to the PR's head branch with a normal push (never forced). Quick checks are back in v1, run only on request. |
| D3 | 2026-12-10 | **Review is a local draft until one submit.** AI findings and my own comments live only in the app as a draft, previewed like GitHub comments; I edit, delete or add. One **Submit review** posts everything (comments + verdict + summary) as a single GitHub review. No "Comment now" and no GitHub pending review in v1. |
| D4 | 2026-12-10 | **Existing GitHub pending review is shown in the app.** Its comments are imported into the local draft; submitting replaces it with one review (see 6.3 edge cases). |
| D5 | 2026-12-10 | **General comments are handled too.** PR conversation comments and review summary text are listed, can go through Resolve with AI, are answered with a quoting PR comment, and carry a local-only "done" mark since GitHub cannot resolve them. |
| D6 | 2026-12-10 | **Fork PRs: no fix flow in v1.** Resolve with AI is disabled on PRs whose head branch is in a fork; reviewing fork PRs works normally (it writes nothing to the fork). |
| D7 | 2026-12-10 | **Code suggestions use GitHub suggestion blocks**, previewed as GitHub's "Suggested change". |
| D8 | 2026-12-10 | **Daily fetch at 06:00** of every PR's state (read-only, never triggers AI) plus manual refresh. The app (and its local database) runs in the background from Windows sign-in; a missed 06:00 fetch runs at next start. This is not an "automatic action" in the sense of section 7: it writes nothing to GitHub. |
| D9 | 2026-12-10 | **PR detail mirrors GitHub's layout** (Conversation / Files changed) with an added AI run panel: choose model, choose rule sets, instruction, one action button. Same rhythm for both flows: run → preview → edit → approve → send. |
| D10 | 2026-12-10 | **One Setup page** with sections Rule sets, Models, Schedule, Repositories, Connections, Defaults (6.4); replaces the separate Rules and Settings pages. The model list comes from Copilot CLI; I choose which models appear in the run panel and a default per flow. |
| D11 | 2026-12-10 | **007 (AI review) before 009 (resolve comments, numbered 008 until D23)**: review writes no code, so it is the safer place to prove AI quality first. |
| D12 | 2026-12-10 | **All proposed extras are in v1**: self-review, re-review of new changes, "new" badges, delete reasons + rule stats, Save as rule, starter rule sets, Open in VS Code, keyboard shortcuts. |
| D13 | 2026-12-10 | **No footer or signature** on anything posted; only the comment itself. Language of AI drafts is a setting (default English, per-repository override). |
| D14 | 2026-12-10 | **One commit per Resolve run** for all approved changes. |
| D15 | 2026-12-10 | **Draft PRs shown** with a label and a hide filter. **Windows notification** after the daily fetch when something is new (counts only), can be turned off. |
| D16 | 2026-12-10 | **Success metrics** are the table in section 8, computed locally. |
| D17 | 2026-12-10 | **Inbox scope is a setting**, default **All, except hidden**; the alternative is Only selected. Both map to GitHub search qualifiers (`-repo:` / `repo:` / `org:`). Awaiting my review also keeps PRs I reviewed that got new commits since (setting, default on). *Note (feature 003): GitHub search limits a query to 256 characters and 5 operators, so the scope is applied locally when the inbox is read; the behaviour is the same.* |
| D18 | 2026-12-12 | **PR detail loads live; the stored copy is for reading only.** A stored copy is kept only while the PR is open and in my lists, and is shown (with a notice) only when GitHub cannot be reached; a merged or closed PR is not shown and its local data is removed. "New" means since I last opened the PR (an old stored copy never counts as opening it). The thread panel defaults to Unresolved on my PRs and All on PRs awaiting my review. Viewed and done marks are local only and never sent to GitHub. |
| D19 | 2026-12-13 | **Rule sets and models (feature 006).** (1) A rule set file is plain Markdown: a header block between `---` lines holding `sanctum-rule-set: 1` and the set `name`, then one `## <title>` section per rule with `- severity:` and optional `- files:` lines, the rationale, and optional `### Good example` / `### Bad example` code blocks; unknown header fields are ignored with a warning so a later shared version can add fields (format in `specs/006-setup-rules-models/contracts/rule-set-file.md`). (2) Rule conflicts are a deterministic title and file-scope comparison (duplicate or severity conflict), never an AI run. (3) A rule has at most one good and one bad example. (4) Setup, Models stores the last good list from Copilot CLI; no built-in model list replaces it. |
| D20 | 2026-12-14 | **AI review and line comments (feature 007).** (1) A draft with unsent comments is **kept read-only for up to 30 days** after its PR is merged or closed (counted from the first time the app sees it closed), listed in the inbox as **Drafts of closed PRs**, where I can read, copy and discard it; this is an exception to D18, whose other local data of a closed PR is still removed. What became of each AI finding (posted, deleted with its reason, dismissed, left unposted) is kept without any comment text, so rule stats (010) survive the draft. (2) A finding that cannot be placed on a changed line is **dropped on its own** and reported with its file and line; the rest of the answer is kept, and only an answer that is not structurally valid fails the whole run. (3) **Submit** posts one review in one REST request, with every position checked against the diff GitHub shows at that moment; a send whose outcome is not known is settled by asking GitHub before another send, so a review is never posted twice; a pending review of mine on github.com is brought into the draft and replaced by the submit. (4) **Severity and rule are shown only in the app**; the posted text is the comment and its suggestion block, nothing else (D13). (5) **Only changes since my last review** covers lines added or changed on the new side since the commit of that review; it is offered only when that commit is still an ancestor of the head. (6) The **Defaults** section of Setup (default verdict, language) has no owning feature yet: the verdict defaults to Comment and drafts are in English unless the instruction says otherwise. |
| D21 | 2026-12-15 | **Awaiting my review also lists PRs assigned to me** (open, not authored by me), next to review-requested ones. Search `is:pr is:open assignee:<login> -author:<login>`; stored with the same review reason `requested` (no new reason, no migration), so they also count as new for the notification. |
| D22 | 2026-12-15 | **A review run sends the whole diff in one Copilot run when it fits** (batch budget raised from 60,000 to 500,000 characters, about 125,000 tokens); only a PR above that is split into batches, so the AI sees every changed file together. Batches, the 40-batch cap and per-batch retry stay for large PRs. |
| D23 | 2026-12-15 | **Design refresh (feature 008).** The all-monospace Wayfind look was hard to read, so the user chose direction **Sky** from three mockups. (1) **Type**: Figtree for reading and interface text, JetBrains Mono for code, file names and branches; comment and AI prose 18px, code 16px (long lines wrap), interface 16px, nothing under 14px, PR title 32px, weights 400 and 500. (2) **Colour**: black and white base, every other colour a pastel with black text on it; sky blue marks the AI. (3) **Theme**: light and dark with an in-app toggle that is remembered and defaults to the system setting; this replaces the system-only rule of feature 002. (4) **Layout**: a slim top navigation (Inbox, Setup), and on the PR files screen the AI controls shrink to one toolbar row and comments and AI findings sit in a margin beside their lines, a note on several lines marking the whole range. (5) **Drafts of closed PRs** stays a link in the inbox, not in the navigation. (6) The feature is inserted as 008, so Resolve comments flow becomes 009 and Activity log becomes 010; D11 and D20 are updated to match. Tokens and `design.md` are amended only by this spec (constitution III). |
| D24 | 2026-12-16 | **Linked issues (feature 011).** (1) **On per repository** in Setup, Repositories (default off; locked while Jira is not connected); a repository that is off is reviewed exactly as before and Jira is never called. (2) **Where keys come from**, in priority order: names of the changed files (last path segment holding a key, every key in it), added or changed diff lines, then branch, title and Jira links (`/browse/KEY`) in the PR body; lowercase text in the body is not scanned. At most 20 keys. A key that Jira does not know is skipped silently. (3) **One step along links**: the issues linked to a found issue are loaded too, never the links of those, at most 50 per run. (4) **Fetched when I press Review with AI**, never ahead of time; the result is saved with the run so a retry uses the same copy. (5) **The AI reads issues as files** in the run's own folder (`issues/<KEY>.md`), listed in the prompt as data; my rules decide whether to read them and what to check. Copilot is given no Jira access: runs have no shell or URL tools and third-party MCP servers are off by policy (005). (6) **A failed issue never blocks the run**; the panel names it with the reason. (7) **The app stays generic**: Katalon- and Zephyr-specific checks live in my own rules, not in the app. (8) Credentials are read-only Jira and Zephyr values from the gitignored env file, server-side only (constitution XIII, 1.5.0). |
| D25 | 2026-12-17 | **Resolve comments flow (feature 009).** (1) **The fix run is read-only**: the same Copilot profile as a review (tools `view,grep,glob`, no write, shell or URL), so no editing tool name has to be proven live. It returns, per comment, exact-text edits (`find` text that occurs once, or a new file) plus an explanation and a drafted reply, or a "no change needed" answer. **The app makes the diff** of each proposal with git, one at a time against the clean head. (2) **A run needs a clean worktree**; applying happens only in the apply step and **Back to proposals** takes it out again; my own changes in the worktree must be pushed through the flow or discarded first. (3) **One commit** made with the clone's git identity, no trailer or signature, `--no-verify` (repository hooks are project commands that start only on my action), pushed with the existing normal push to the PR head branch; never forced, refused on a fork, a moved head or a moved branch, and the commit stays in the worktree. (4) **Replies and resolves go through a ledger**: a row per reply, claimed before the send, so a reply is never posted twice; an outcome that is not known is settled by reading GitHub; a general comment is answered with a PR comment that quotes it and mentions its author. (5) **Quick check** is one command per repository, run as a program with arguments (no shell syntax, no script wrapper on Windows), 5 minutes and 2 MiB, scrubbed of the app's secrets, only when I press the button. (6) **At most 20 comments** per run. (7) **Defaults**: "also resolve thread" is off until switched on, and never pre-ticked on a no-change reply. (8) Spec: `specs/009-resolve-comments-flow/`. |
| D26 | 2026-12-31 | **Desktop app (feature 014).** So that other people can use the app without Podman, Node or a terminal: (1) it ships as **one Windows installer** (Electron); Git and Copilot CLI stay separate installs with their own sign-ins. (2) The **database is embedded** and its files live in a **data folder chosen in the installer**, with a default in the user's Windows profile; each person has their own, nothing is shared or synchronised. (3) **Keys are entered in the app**, on first start and in Setup → Connections, saved encrypted for the Windows account, checked before they are saved and never shown again. This replaces the env file of D1 and D24 (8); the classic token and its two scopes stay. (4) Closing the window keeps the app running for the daily fetch (D8). (5) The last web version is kept as release **v0.1.0**. (6) Not included: macOS and Linux, automatic updates, a signed installer, moving the data of the web version over. Constitution 2.0.0. |
| D27 | 2027-01-01 | **The quick check is removed (feature 015).** The user did not need it, and it repeated under every repository in Setup. The setting, the button and the stored commands and results are gone; old entries stay in Activity. Replaces the quick check part of D2 and point (5) of D25. |
| D28 | 2027-01-02 | **The discussion in linked tickets (changes D24).** The team discusses a test case in the ticket linked to it, not in the test case. (1) A ticket reached by a link keeps its **10 newest comments**, like a ticket the PR names (before: 3). (2) Project keys of **up to 20 characters** are recognised (before: 10, so a test case with a longer key was skipped without a notice). (3) Still **one step along links**: a ticket that is only mentioned in a comment is not loaded. (4) The starter rule set gets two rules, one for what was **agreed** in the comments and one for questions that are **still open**; steps the manual test leaves to a person are not reported as missing. The app itself knows no project or ticket type by name. |
| D29 | 2027-01-02 | **Five starter rule sets for Katalon tests.** The review rules the user's team already works with are split by what they look at, so a run can use only the sets that fit the PR: "Katalon - Script structure and steps", "Katalon - Script code quality", "Katalon - JSON test data" and "Katalon - Keywords and page objects", next to "Katalon - Align manual with automation script". Rules that need a command to run (the linter) or that fit one client only are left out. |


## 11. Open questions

None open. (The rule set file format was decided in feature 006: D19.)
