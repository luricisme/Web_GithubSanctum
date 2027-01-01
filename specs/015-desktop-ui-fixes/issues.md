# Desktop UI issues (015)

Collected from the user. Nothing here is implemented until the user says so.

<!-- One section per issue:
## 1. Short title
- **Screen:**
- **Now:**
- **Wanted:**
- **When:** (desktop only or browser too, window size, zoom, theme)
-->

## 1. The PR title in the inbox opens GitHub instead of the app

- **Screen:** Inbox, the PR title in each row (both tabs: My PRs, Awaiting my review).
- **Now:** Clicking the title opens the PR on GitHub.
- **Wanted:** Clicking the title opens the PR page in the app. Only "Open on GitHub" goes to GitHub.
- **When:** Always, desktop and browser: the title is a plain link to the GitHub address.
- **Where:** `src/components/sections/inbox/PrRow.tsx`, the first `<a href={pr.url}>`. Use the same
  `prHref(...)` link as "Open in app", with `prefetch={false}`, so "Back to inbox" keeps the filters.
- **Test:** `tests/e2e/inbox.spec.ts` checks both buttons but not where the title goes; add it.
- **"Open in app" button:** stays; it will do the same as the title. The user did not ask to remove it.

## 2. Clickable controls show the arrow instead of the pointer cursor

- **Screen:** All screens.
- **Now:** Hovering a button, tab, dropdown or plain checkbox keeps the arrow cursor. Links, the switch,
  the custom checkbox and the expandable headings already show the pointer.
- **Wanted:** Everything that can be clicked shows the pointer: buttons, tabs, dropdowns, links,
  checkboxes, radio buttons and their labels, expandable headings. Confirmed by the user: change all.
- **When:** Always, desktop and browser. Tailwind CSS v4 leaves these on the default cursor and the
  project adds no rule of its own.
- **Missing it today:** everything made with `ui/button.tsx` (Refresh, Save, the dialog actions, ...),
  the tabs in `ui/tabs.tsx`, the owner button in `setup/RepoPicker.tsx`, `ui/select.tsx` (Repository,
  Sort, ...), and the plain checkboxes, radio buttons and most labels (AI run, resolve, submit, rules).
- **Where:** one rule in the base layer of `src/app/globals.css` for `button`, `select`, `summary`,
  `label`, `input[type="checkbox"]` and `input[type="radio"]`, not disabled, instead of a class on each.
  Tabs are buttons, so it covers them. Links with an address have the pointer from the browser.
- **Keep:** disabled controls do not get the pointer. Refresh stays `not-allowed` while it runs; its
  utility class wins over the base layer. Text fields keep the text cursor.
- **Test:** none checks the cursor today; add one e2e check for a button, a tab, a dropdown and a
  disabled control.

## 3. The instruction box grows when it is clicked

- **Screen:** A PR's page, the "Instruction (optional)" box in AI review and the same box in the resolve
  panel. These are the only two text boxes in the app that change size.
- **Now:** The box is one line high and grows when it gets focus, then shrinks again. Everything below
  it, and the run button beside it, jumps.
- **Wanted:** The box always has the large size and never changes size.
- **When:** Windows 1024px and wider, desktop and browser. On narrower windows it stays one line.
- **Where:** `h-11 min-h-11! ... lg:focus:h-28` in `review/AiRunPanel.tsx` and
  `resolve/ResolvePanel.tsx`; use `h-28` at all times and all widths.
- **Conflict to check:** the growth was a choice of feature 008 (contracts/margin-notes.md, "The AI
  toolbar"), to keep the first changed line in view without scrolling at 1280x800 and 1440x900 (008
  FR-016, SC-002). The large box takes 68px more. Measure this first. If the line no longer fits, tell
  the user and let them choose; do not weaken the test silently.
- **Also update:** the 008 contract text and the visual baselines of both panels and of the PR pages.
- **Test:** the box has the same height before and after focus, in both panels.

## 4. The code view stops short of the window edges

- **Screen:** A PR's page, "Files changed" tab: the file list and the diffs.
- **Now:** On a wide window the view stays in a centred column with empty space on both sides. Long code
  lines wrap and long file paths are cut off, although there is room.
- **Wanted:** The code view uses the whole window width, up to both edges, as on GitHub: the file list at
  the left edge, the code filling the rest.
- **When:** Windows wider than 1440px, desktop and browser.
- **Where:** the limit is `max-w-(--container)` (90rem) on `<main>` in
  `src/app/pr/[owner]/[repo]/[number]/page.tsx`. It wraps the header, both tabs and the AI panel, so the
  file area has to get out of it (`pr/PrFrame.tsx`, `pr/FilesView.tsx`). Do not change `--container`: the
  Inbox, Activity, Setup and the top bar use it too.
- **Assumed:** only the file list and diffs go full width, with a small gap at the window edge. The PR
  header, the AI review panel and the Conversation tab keep their width: long prose is hard to read wide.
- **Check:** both layouts (unified, split), files with comments (issue 6), and no sideways scroll at 375, 768
  and 1280px and at 200% zoom (008 SC-006).
- **Test:** at 1920px the file area reaches both window edges; at 1280px nothing changes.
- **Related:** the file list itself changes in issue 5.

## 5. The changed-files list is flat; make it a folder tree as on GitHub

- **Screen:** A PR's page, "Files changed" tab, the file list. The same list is behind the "Files (n)"
  button on windows narrower than 1360px, so both change.
- **Now:** One flat list with the full path of each file. The path is cut at the end, so the file name,
  the part that matters, is often not visible.
- **Wanted:** A folder tree as in the user's GitHub picture:
  - Folders that open and close, all open at first. Files are indented under their folder.
  - Only the file name on each row; the full path stays in the tooltip.
  - One line per file, with an icon for added, modified, deleted or renamed, also named for screen
    readers so the meaning never rests on colour alone.
  - The number of review threads at the right, with a comment icon.
  - The file in view is highlighted.
- **When:** Always, desktop and browser.
- **Where:** `pr/FileList.tsx` (used twice by `pr/FilesView.tsx`), `pr/FileLink.tsx`, and one small
  function that turns paths into a tree. Folders can be `<details>`, as elsewhere in the app: keyboard
  support comes with it and no library is needed. Icons come from lucide-react, already used.
- **Assumed:** the +/- counts and the change word leave the list, as on GitHub; both stay in each file's
  own header. A folder that holds only one folder is joined with it on one row ("src/main/java").
- **Order:** the diffs must follow the same order as the tree, or scrolling jumps around in it. Check
  the order GitHub returns first.
- **Keep:** clicking a file opens its section and scrolls to it; the list works with 3,000 files; paths
  are untrusted text (`visibleEscapes`); a renamed file still shows its old path in the tooltip.
- **Not included:** GitHub's "Filter files" box and its filter button. The user asked for the tree only.
- **Test:** a unit test for the tree function (nested, root file, joined folders, rename); e2e: close and
  open a folder, click a file, the highlight follows. Update the tests that read the flat list and the
  visual baselines.

## 6. The code changes width between files with comments and files without

- **Screen:** A PR's page, "Files changed" tab, unified layout.
- **Now:** A file with a comment gets a note margin of 460px at its right and its code becomes that much
  narrower. The next file without a comment is wide again, so the right edge jumps in and out while
  scrolling. A file also shrinks when its first comment is added.
- **Wanted:** The code has one fixed width in every file, with or without comments, and is easy to read.
- **When:** Windows 1024px and wider, desktop and browser. The split layout does not do this: its comments
  are already under their line.
- **Where:** `data-has-notes` in `pr/MarginLayout.tsx`, set from `pr/FileSection.tsx`, and the rules for
  `[data-margin="on"][data-has-notes]` in `src/app/globals.css`.
- **Decided by the user: comments go under their line, as on GitHub.** Every file uses the full width,
  which also fits issue 4. The split layout already works this way: use the same path for unified and
  remove the margin code that nothing uses any more. This replaces the notes beside the code from
  feature 008. Rejected: keeping the notes beside the code and reserving 460px in every file.
- **Keep:** the note's number, source mark and "Line N" / "Lines N to M" label, the bar on the lines of a
  range, the highlight between a note and its lines, and every action on a note. Only the thin line and
  the bracket go, because the note now sits under its line. Notes keep a readable width, not the full one.
- **Also update:** feature 008 rules (FR-017, FR-018, FR-020, FR-023, FR-025, the edge case "A file with
  no notes", contracts/margin-notes.md), `tests/e2e/margin-notes.spec.ts` and the visual baselines.
- **Test:** the code card of a file with a comment and of one without have the same left and right edges,
  before and after a comment is added.

## 7. "AI review" and "Resolve with AI" do not look like the same kind of panel

- **Screen:** A PR's page. On my own PR both panels show, one above the other.
- **Now:** They have the same fields but were built separately, so they differ:
  | | AI review | Resolve with AI |
  |---|---|---|
  | Title | with the sky-blue AI diamond | no mark |
  | Model | 224px wide | as wide as its text |
  | Rule sets | blue chips | plain checkboxes |
  | No rule sets | a line in the field's place, with a link to Setup | the field is missing, a line at the bottom |
  | No model | "No model chosen" | an empty list |
  | Instruction | with "0 of 1000 characters" | no counter |
  | Run button | beside the box, level with it | under a count and above "Open in VS Code", which pushes the box down |
- **Wanted:** The same look and the same positions in both: title with the mark, Model, Rule sets,
  Instruction with its counter, and the run button at the right, level with the bottom of the box.
- **When:** Always, desktop and browser.
- **Where:** `review/AiRunPanel.tsx` and `resolve/ResolvePanel.tsx`. Move Model, Rule sets and Instruction
  into one shared component, so the panels cannot drift apart again.
- **Only in Resolve:** "Open in VS Code" goes above the run button; "0 of 20 comments ticked" goes on the
  line under the panel's fields, together with the hint to tick a comment. Issue 3 makes the box tall
  enough for two buttons beside it.
- **Keep:** what each panel does, its labels and its test ids.
- **Test:** the shared fields have the same position and size in both panels; update the visual baselines.

## 8. Rule sets take too much room when there are many

- **Screen:** The "Rule sets" field of both AI panels (issue 7).
- **Now:** Every rule set is always on show. The app allows 50. In AI review the chips wrap and then scroll
  inside a box 96px high, so some are hidden with little sign of it. In Resolve they wrap without limit
  and push the page down.
- **Wanted:** A tidy field that stays the same size with 2 or 50 rule sets.
- **Decided by the user:** one dropdown, as high as Model and next to it. Closed, it names
  what is chosen: "General practice, TypeScript", or "General practice, TypeScript +3 more", or "None".
  Clicking it opens a list of checkboxes over the page, which scrolls when long and has "Select all" and
  "Clear". Rule sets that apply stay ticked at the start, as today.
- **Trade-off:** changing a rule set takes one more click. Feature 008 (research R7) turned a popover down
  for that reason and because tests use the checkboxes directly; those tests then open the list first.
- **Where:** the shared component of issue 7. Use the popover of `radix-ui`, already installed, as a new
  `ui/popover.tsx` in shadcn style; no new dependency.
- **Keep:** works by keyboard, Escape closes it and focus returns to the field; the chosen names are
  available to screen readers; disabled while a run is going; the "Add rules in Setup" line when there
  are none.
- **Test:** with 50 rule sets the panel is as high as with 2; tick, untick, select all, clear; the choice
  is what the run uses.

## 9. Remove the quick check

- **Screen:** Setup, Repositories: the "Quick check: none" line under every repository. Resolve with AI, the
  apply step: the "Run quick check" button and its result.
- **Now:** An optional command per repository that tests the AI's changes before the commit. The user did
  not understand what it was for, and it repeats under every repository.
- **Wanted:** Gone. **Decided by the user:** it is not needed. The whole feature goes, not only the line in
  Setup: without the setting, the button and its "Add one in Setup" link lead nowhere.
- **When:** Always, desktop and browser.
- **Where:**
  - Screens: `setup/QuickCheckField.tsx`, `resolve/QuickCheckPanel.tsx` (delete); `setup/RepoPicker.tsx`,
    `setup/RepositoriesPanel.tsx`, `resolve/ResolveDock.tsx`, `resolve/ResolveProvider.tsx`.
  - Logic: `src/server/resolve/quick-check.ts`, `src/server/settings/quick-check.ts`,
    `src/lib/resolve/command.ts` (delete); the parts in `app/setup/actions.ts`, `app/pr/resolve-actions.ts`,
    `src/server/resolve/` (ops, store), `src/server/runs/active-runs.ts`, `src/lib/ai/limits.ts`, the
    settings and resolve types, `desktop/server.ts` and `scripts/fixture-stack.ts`.
  - Database: a migration that drops `quick_check_commands` and `resolve_quick_checks`. Saved commands and
    old results are lost; the app makes a backup before every migration.
- **Keep:** the activity log still shows quick checks that ran before, so their entry kind and filter stay.
  Approve, apply, back, commit and push do not change; a check never blocked them.
- **Also update:** `docs/product.md` (term, 6.2 step 5, Setup, a new decision that replaces that part of
  D2 and D25). The constitution only says such commands never run by themselves, so it needs no change.
- **Test:** delete the quick check tests, take the check out of the resolve and Setup e2e tests, and
  update the visual baselines.
