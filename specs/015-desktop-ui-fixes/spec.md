# Spec: desktop UI fixes

Feature 015 from docs/product.md: nine fixes the user asked for after using the desktop app. Screens, causes
and decisions of each one are in [issues.md](issues.md); this file holds the rules that result from them.
All of them apply in the desktop app and in the browser.

## User stories

1. **(P1) Read a pull request.** The code uses the window, keeps one width in every file, and the files are a
   folder tree. *Test*: open a PR with and without comments at 1920px and 1280px.
2. **(P1) Start an AI run.** "AI review" and "Resolve with AI" look and work the same, and stay the same size
   with 2 or 50 rule sets. *Test*: compare both panels on my own PR.
3. **(P2) Move around.** The PR title opens the PR in the app and everything clickable shows the pointer.
4. **(P2) Less to understand.** The quick check is gone.

## Requirements

- **FR-001** The PR title in the inbox opens the PR page in the app and keeps the inbox filters for "Back to
  inbox". Only "Open on GitHub" goes to GitHub (1).
- **FR-002** Every enabled button, tab, dropdown, checkbox, radio button, their labels and every expandable
  heading shows the pointer cursor. A disabled one does not (2).
- **FR-003** The instruction box of both AI panels has one fixed size, focused or not (3).
- **FR-004** The file list and the diffs of "Files changed" use the whole window width. The PR header, the AI
  panels and "Conversation" keep the page width (4).
- **FR-005** The changed files are a tree: folders open and close and start open, a folder that holds only one
  folder is joined with it, a row shows the file name, an icon with a word for the change, and the number of
  review threads. The file in view is marked. The diffs follow the order of the tree (5).
- **FR-006** Comments, findings and drafts sit under their line in both layouts and at every width. The code of
  a file has the same width with and without them. A note keeps its number, source mark, line label, the bar on
  its lines and the highlight between both. This replaces the margin of feature 008 (FR-017, FR-018, FR-020,
  FR-023 and FR-025 of that spec) (6).
- **FR-007** Both AI panels show title with the AI mark, Model, Rule sets, Instruction with its counter, and the
  run button level with the bottom of the box, at the same positions and sizes (7).
- **FR-008** Rule sets are one dropdown beside Model. Closed, it names what is chosen: up to two names, then
  "+N more", or "None". Open, it lists checkboxes, scrolls when long, and has "Select all" and "Clear". Escape
  closes it and focus returns to the field (8).
- **FR-009** The quick check is removed: its setting, button, results and stored data. Old entries stay in
  Activity (9).

## Success criteria

- **SC-001** At 1280x800 and 1440x900 the first changed line stays visible without scrolling (008 SC-002). If the
  larger instruction box prevents this, the user decides; the test is not weakened silently.
  **Measured 2027-01-01; the user accepts it as it is (same day):** true only while the AI panel loads, which is when the test measures.
  Once the panel is ready, on web-app#1207 at 1280x800, that line ends at 1072px; before this feature it ended at
  about 1003px, so it did not fit then either. The larger box adds 68px.
- **SC-002** No screen scrolls sideways at 375, 768, 1280 and 1920px, nor at 200% zoom.
- **SC-003** A PR of 3,000 files still opens and its tree still works.

## Experience & Feel

For one developer who reviews all day and knows GitHub's own review page. Calm and familiar: nothing jumps or
changes size, the code gets the room. Reference: GitHub's "Files changed".

## Safety & Permissions

Nothing here writes to GitHub or git, or changes how Copilot CLI is run. Removing the quick check removes the one
place where the app ran a project's own command. Its two tables are dropped by a migration; the desktop app backs
up the database before every migration. File paths stay untrusted text (`visibleEscapes`).
