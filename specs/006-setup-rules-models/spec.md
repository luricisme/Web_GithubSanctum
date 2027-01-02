# Feature Specification: Setup: Rule Sets and Models

**Feature Branch**: `006-setup-rules-models`

**Created**: 2026-12-13

**Status**: Draft

**Roadmap**: Feature 006 from docs/product.md: Setup: rule sets + models (depends on 003 and 005).

**Input**: User description: "Feature 006 from docs/product.md: Setup: rule sets + models. Add two sections to the Setup page (6.4): Rule sets (CRUD, per-repository scope, import/export Markdown, effective-rules preview, starter rule sets) and Models (list read from Copilot CLI without an AI run, which models show in the run panel, a default for Review and a default for Resolve). Rule stats are not in this feature (feature 009)."

## Clarifications

### Session 2026-12-13

- Q: What counts as a "conflict" in the effective-rules preview? → A: A deterministic check only, no AI. Two applicable rules conflict when their titles are the same (ignoring letter case and extra spaces) and their file scopes overlap, meaning either has no file scope or they share at least one identical pattern. Same title and same severity is flagged as a **duplicate**; same title and different severity is flagged as a **severity conflict**. Contradictions in meaning are not detected.
- Q: How many good/bad examples can a rule hold? → A: At most one good example and one bad example per rule, both optional, each free text that may contain code.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Keep my own review rules in rule sets (Priority: P1)

As the developer, I open **Setup → Rule sets** and keep my review conventions there as named rule sets. I can create a rule set, rename it, duplicate it, delete it and switch it on or off. Inside a rule set I add rules; each rule has a title, a description/rationale, a default severity (blocker, major, minor or nit), an optional file scope such as `*.groovy` or `src/api/**`, and optional good and bad examples. Everything is saved on my machine and is still there after I close and reopen the app.

**Why this priority**: Rules are what make AI findings "mine" (product principle 3). Features 007 and 008 read the rule sets created here. Without a place to write them, a run can only use general good practice.

**Independent Test**: Create a rule set with three rules covering each severity and one file scope, rename it, duplicate it, disable the copy, delete the original, restart the app, and check that exactly the copy remains with its three rules intact and disabled. Delivers a usable personal rule library even without scope, import, starter sets or models.

**Acceptance Scenarios**:

1. **Given** no rule sets, **When** I open Setup → Rule sets, **Then** I see an empty state that explains what a rule set is and offers **New rule set** and **Add a starter set**.
2. **Given** the New rule set form, **When** I give it a name and save, **Then** it appears in the list, enabled, applying to all repositories, with zero rules.
3. **Given** a rule set, **When** I add a rule with a title, a rationale and a severity, **Then** the rule is saved in that set; the file scope and the examples are optional and may stay empty.
4. **Given** a rule form, **When** I leave the title empty, choose no severity, or enter a file scope that is not a valid pattern, **Then** the form says which field is wrong and saves nothing.
5. **Given** two rule sets, **When** I rename one to the name of the other (ignoring letter case), **Then** the rename is refused with a message that the name is taken.
6. **Given** a rule set with rules, **When** I choose **Duplicate**, **Then** a new set appears with the same rules, a name that says it is a copy, and the same enabled state and scope; changing the copy never changes the original.
7. **Given** a rule set, **When** I choose **Delete**, **Then** a confirmation names the set and the number of rules it holds; only on confirm is it removed with its rules.
8. **Given** a rule set, **When** I switch it off, **Then** it stays in the list marked as off and is not offered to any run; switching it on restores it.
9. **Given** I am editing a rule and navigate away with unsaved changes, **When** I leave, **Then** the app asks whether to keep or discard them.

---

### User Story 2 - Choose which Copilot models I can pick (Priority: P1)

As the developer, I open **Setup → Models** and see the models my Copilot CLI offers, read from Copilot CLI itself so the list matches my plan. I tick the ones that should appear in the run panel, and I choose one default model for **Review** and one default model for **Resolve**. A run always names its model; there is no "CLI default" option.

**Why this priority**: Every AI run needs a model (feature 005 decision: a missing model is refused). Features 007 and 008 cannot start a run until a model has been chosen here.

**Independent Test**: With Copilot CLI replaced by a recorded model list, open Setup → Models, tick two models, set different defaults for Review and Resolve, reload the page, and check that the ticks and both defaults are kept. Then remove one ticked model from the recorded list, reload, and check that it is flagged. Delivers the model choice with no rule sets existing.

**Acceptance Scenarios**:

1. **Given** Copilot CLI is installed and signed in, **When** I open Setup → Models, **Then** the app reads the list from Copilot CLI without starting an AI run and shows each model with its name, its short description and the usage cost Copilot reports for it (for example "1x"), and says when the list was read.
2. **Given** the list contains `auto` or models of a custom provider, **When** I read the list, **Then** they are shown like any other model, labelled so I can tell them apart, and I can tick them.
3. **Given** the list is shown, **When** I tick or untick models, **Then** only the ticked models are offered in the run panel of features 007 and 008.
4. **Given** the list is shown, **When** I choose a default for Review and a default for Resolve, **Then** each default must be one of the ticked models; the two defaults may differ.
5. **Given** I have never chosen defaults, **When** I open Setup → Models, **Then** no default is pre-saved; the app offers the model Copilot reports as current as a one-click suggestion, and until both defaults are saved Setup shows that Review and Resolve cannot run yet.
6. **Given** a ticked model or a default is no longer in the list Copilot CLI returns, **When** I open Models, **Then** it is flagged "no longer offered by Copilot"; the run panel does not offer it, and where a flagged model was the default the run panel falls back to the default of that flow or, if that is flagged too, asks me to choose.
7. **Given** I press **Read again**, **When** Copilot CLI answers, **Then** the list and its read time update; while it runs the button shows that it is working and cannot be pressed twice.
8. **Given** Copilot CLI is missing, too old, not signed in or does not answer in time, **When** I open Models, **Then** the section explains the reason in plain words with a link to Setup → Connections, shows the last list that was read (marked with its age) if there is one, and keeps my ticks and defaults untouched.

---

### User Story 3 - Say where each rule set applies and see what a run would use (Priority: P2)

As the developer, I decide for each rule set whether it applies to **all repositories** or only to **selected repositories**. In an **Effective rules preview** I pick a repository and see exactly which rule sets and which rules a run on a PR in that repository would use, and which ones would not be used and why.

**Why this priority**: The run panel pre-ticks rule sets from this scope (product 6.1.1). Seeing the outcome before a run builds trust that the right conventions are applied; but rule sets already work with the default "all repositories", so this is not needed for a first useful version.

**Independent Test**: Make one set for all repositories, one for repository A only, one disabled. Preview repository A, repository B and a repository the inbox does not know, and check each result against the expected set of rules.

**Acceptance Scenarios**:

1. **Given** a rule set, **When** I choose "selected repositories", **Then** I can pick repositories from the ones the app knows (from the Repositories section) or add one by name, and the set shows how many it applies to; picking none is refused with a message.
2. **Given** a rule set switched to "all repositories", **When** I look at it, **Then** the previously selected repositories are kept in memory only until I leave the form, so switching back by mistake does not lose them within the same edit.
3. **Given** I choose a repository in the preview, **When** the preview opens, **Then** it lists every enabled rule set that applies to that repository with its rules (title, severity, file scope), and lists separately the sets left out and the reason: "switched off" or "applies only to other repositories".
4. **Given** the preview for a repository, **When** no rule set applies, **Then** it says that a run would use general good practice and that no rules apply.
5. **Given** two applicable rules with the same title (ignoring letter case and extra spaces) and overlapping file scopes, **When** I open the preview, **Then** both are flagged with a short reason, **duplicate** when their severities match and **severity conflict** when they differ, with a link to each rule; rules with the same title but file scopes that share no pattern are not flagged.
6. **Given** a rule with a file scope, **When** I read the preview, **Then** its file scope is shown so I can tell which files it will be checked against; a rule without a file scope is shown as "all files".

---

### User Story 4 - Start from a starter rule set (Priority: P2)

As the developer, I can add one or more starter rule sets for Katalon tests as a starting point. Each starter set arrives as my own ordinary rule set that I can edit, rename, duplicate or delete.

**Why this priority**: Writing the first rules from nothing is the main reason to postpone setup. Starter sets turn an empty page into a working library in one step.

**Independent Test**: From the empty state add the starter set, edit one of its rules, then add the same starter again, and check both copies exist independently and the edit did not change the second one.

**Acceptance Scenarios**:

1. **Given** Setup → Rule sets, **When** I open **Add a starter set**, **Then** I see each starter set with its description and its number of rules, and can read their rules before adding.
2. **Given** a starter set, **When** I add it, **Then** a normal rule set is created in my list (enabled, all repositories) with the starter's rules; nothing links it to the starter afterwards.
3. **Given** I already added a starter, **When** I add the same starter again, **Then** a second independent copy is created with a distinct name.
4. **Given** a starter set, **When** I edit or delete its copy, **Then** the starter itself offered by the app is unchanged.

---

### User Story 5 - Export a rule set to Markdown and import one back (Priority: P3)

As the developer, I export a rule set to a Markdown file to keep it, reuse it on another machine or hand it to a teammate by hand, and I import a Markdown file to create a rule set. The file is plain Markdown with a small header block, readable without the app. Sharing itself is not a feature of version 1.

**Why this priority**: It gives backup and manual sharing, but the rules are useful without it.

**Independent Test**: Export a rule set containing every field (all four severities, file scopes, examples, awkward characters), delete the set, import the file, and check the result is identical to the original. Then import a file with a broken rule and check nothing is created.

**Acceptance Scenarios**:

1. **Given** a rule set, **When** I choose **Export**, **Then** I get a single `.md` file named after the set whose header block holds the format version and the set name, followed by one section per rule with its title, severity, file scope, rationale and examples.
2. **Given** an exported file, **When** I import it, **Then** the app first shows a preview (set name, number of rules, any warnings) and creates the set only after I confirm; the new set is enabled and applies to all repositories.
3. **Given** a file whose set name already exists, **When** I import it, **Then** the app proposes a distinct name (and lets me change it); it never overwrites an existing set.
4. **Given** a file with a problem (not Markdown text, no header, unknown format version, a rule without a title, an invalid severity or file scope, too large), **When** I import it, **Then** nothing is created and the message names the problem and the line or rule it is in.
5. **Given** a file with header fields the app does not know, **When** I import it, **Then** the known parts are imported and the preview lists the ignored fields as a warning.
6. **Given** an export followed by an import, **When** I compare the two sets, **Then** names, rules, severities, file scopes, rationales and examples are identical.
7. **Given** a rule text that contains Markdown or HTML markup, **When** it is shown anywhere in the app, **Then** it is displayed as text, never run.

---

### Edge Cases

- Copilot CLI answers with an empty model list: Models says that no models are offered for this account and keeps previous ticks, flagged; no default can be saved.
- Copilot CLI lists the same model twice (as `auto` has been seen): it is shown once.
- Copilot CLI is slow: the read stops at its time limit and reports a timeout; the page stays usable meanwhile.
- A model name from Copilot that the app cannot pass safely to a run is left out of the list, and the list says how many were left out.
- A model Copilot reports as not enabled for this account is shown but cannot be ticked, with the reason.
- A repository selected for a rule set disappears from the inbox or from GitHub: it stays in the set's list, marked "not currently seen", and the set keeps applying to it by name.
- A rule set is deleted while its effective preview or edit form is open: the open view says it no longer exists and offers to go back to the list.
- A rule set is edited in two browser tabs: the second save is refused with a message that the set changed, offering to reload (no silent overwrite).
- Very large rule sets: a rule set may hold up to 100 rules and a rule's text has length limits; going over is refused with the limit named, because rule text is sent to the AI later.
- Import of a very large file or a file in another text encoding: refused or decoded with a clear message; nothing is half-imported.
- Rule titles that look identical in one set: allowed, but the preview flags them as duplicates or severity conflicts.
- Two rules that contradict each other in meaning but have different titles are not detected; the preview says only that it compares titles and file scopes.
- A file scope that matches nothing in a repository is valid; the app cannot know.
- The local database is not running: Setup shows the same "service down" help as other Setup sections and changes nothing.

## Experience & Feel *(mandatory)*

- **Audience**: Me and teammates who run their own copy: developers and QA engineers who review PRs daily and know their conventions well. They come to Setup rarely, in short sessions, to tune the rules or models before a run.
- **Intended emotional tone**: Calm, precise and in control. Setting up must feel like editing a well-organised notebook, not filling in a form. It never feels risky: nothing here touches GitHub, and every destructive step says exactly what it will remove.
- **Reference sites**: None. Stay consistent with the existing Setup sections (Connections, Schedule, Repositories) and the locked design system from feature 002. Hairline appears only on the empty state of Rule sets, at most one figure on the screen (constitution V).

## Safety & Permissions *(mandatory if the feature writes to GitHub or git, or runs Copilot CLI; otherwise "N/A")*

- **Write actions**: None to GitHub or git. The feature writes only local data: rule sets, rules, model choices. Export creates a file in the browser's download, import reads a file I choose; both are my actions.
- **Preview shown before each write**: Local writes that destroy or create something from outside show a preview or confirmation: Delete names the set and its rule count; Import shows the set name, rule count and warnings before creating anything; Add a starter lets me read its rules first.
- **AI proposals**: None. This feature runs no AI review or fix. The only Copilot CLI call lists models; no prompt is sent, so no model runs and no premium request is used.
- **Audit log entry**: None required, since nothing is written to GitHub or git (constitution XI covers those writes). Local setting changes are not logged.
- **Copilot CLI scope**: One read-only command, listing the models through Copilot CLI's non-interactive protocol (as recorded in the 005 decision record), started from the one resolved Copilot executable, in an empty temporary folder with no repository content, with its own short time limit, no trust or allow-all flags, no tools, and an environment scrubbed of GitHub and Copilot credential variables. Its answer is validated against a schema before it reaches the screen. Started only when I open Models or press Read again, never in the background.
- **Untrusted input**: Model names and descriptions come from Copilot CLI and custom providers and are shown as plain text; a model name is accepted for a run only if it passes the same safe-name check as runs. Imported Markdown files and rule text are untrusted: shown as plain text, limited in size, and later sent to the AI only as data (features 007 and 008 handle prompt-injection awareness).
- **GitHub scopes needed**: None beyond the two already in use. The repository list for scoping comes from what feature 003 already fetched.
- **Failure handling**: Copilot CLI missing, too old, not signed in, no usable model, timeout or malformed answer: a clear message in the section, the last known list kept and marked with its age, nothing else changed. Database unavailable: the Setup "service down" help. Invalid import: nothing created.

## Requirements *(mandatory)*

### Functional Requirements

**Rule sets**

- **FR-001**: The Setup page MUST have a **Rule sets** section and a **Models** section in its side navigation, reachable by keyboard and by link from the inbox empty state wherever a missing rule set or model blocks the user.
- **FR-002**: Users MUST be able to create, rename, duplicate, delete, enable and disable a rule set.
- **FR-003**: Rule set names MUST be required, unique ignoring letter case, and limited in length; a refused name MUST say why.
- **FR-004**: Users MUST be able to add, edit and delete rules inside a rule set. A rule MUST have a title and a default severity (blocker, major, minor or nit), and MAY have a description/rationale, a file scope, and at most one good example and one bad example (each free text that may contain code).
- **FR-005**: A file scope MUST accept one or more path patterns (for example `*.groovy`, `src/api/**`); invalid patterns MUST be refused before saving and the field named.
- **FR-006**: Duplicating a rule set MUST create an independent copy; deleting MUST require a confirmation naming the set and its number of rules.
- **FR-007**: A disabled rule set MUST NOT be offered to any run and MUST NOT appear in the effective rules of any repository.
- **FR-008**: Every rule set MUST apply either to all repositories or to selected repositories; selected MUST hold at least one repository. The default for a new set is all repositories.
- **FR-009**: Repositories for a selected scope MUST be pickable from the repositories the app already knows (Setup → Repositories) and addable by name in the form `owner/name`.
- **FR-010**: The **Effective rules preview** MUST take a repository and list the enabled rule sets that apply to it with their rules (title, severity, file scope), and separately list the sets left out with the reason. The result MUST be the same selection that the run panel of features 007 and 008 pre-ticks.
- **FR-011**: The preview MUST flag **duplicates** and **severity conflicts** between applicable rules, using only a deterministic comparison (same title ignoring letter case and extra spaces, and overlapping file scopes: either has none, or they share an identical pattern), and MUST show which rules are involved and why. It MUST NOT start an AI run to find conflicts.
- **FR-012**: The app MUST offer five starter rule sets. "Katalon - Script structure and steps", "Katalon - Script code quality", "Katalon - JSON test data" and "Katalon - Keywords and page objects" check the script, its JSON data and the shared keywords (added 2027-01-02). "Katalon - Align manual with automation script": the manual test steps and the linked Jira issues of feature 011, checked one by one against the script's actions, checkpoints, values and defect notes, and the comments of the test case and its linked tickets for what was agreed or is still open (changed 2027-01-02; it replaces general practice, TypeScript, Groovy/Katalon and security); adding one MUST create an independent, editable copy, and the starter MUST stay unchanged.
- **FR-013**: Export MUST produce one plain Markdown file per rule set with a small header block (format version and set name) followed by one section per rule; the format MUST be documented so a future shared version can read the same files.
- **FR-014**: Import MUST validate the whole file before creating anything, show a preview with warnings, create the set only after confirmation, never overwrite an existing set, and name the problem and its location when it refuses a file.
- **FR-015**: Export followed by import MUST reproduce the set's name, rules, severities, file scopes, rationales and examples exactly.
- **FR-016**: Rule text, set names and imported content MUST be shown as plain text, never as active markup, and MUST respect length limits (a set holds at most 100 rules).
- **FR-017**: Rule sets and rules MUST be stored locally, survive restarts, and never leave the machine. Concurrent edits MUST NOT silently overwrite each other.

**Models**

- **FR-018**: The Models section MUST obtain the list of models from Copilot CLI itself, without starting an AI run, and show for each model its name, description and the usage cost reported by Copilot, plus when the list was read.
- **FR-019**: Models offered by `auto` and by custom providers MUST be shown and labelled, not hidden; duplicates MUST be shown once.
- **FR-020**: Users MUST be able to tick which models appear in the run panel, and MUST choose one default model for Review and one for Resolve, each among the ticked models.
- **FR-021**: The app MUST NOT save a default on the user's behalf; it MAY suggest the model Copilot reports as current.
- **FR-022**: A run MUST always name a model; there is no "CLI default" choice anywhere. Until both defaults exist, Setup MUST state that Review and Resolve cannot run yet.
- **FR-023**: A ticked model or default that Copilot CLI no longer offers MUST be flagged; the run panel MUST NOT offer a flagged model and MUST fall back to the flow's default, or ask the user to choose when that default is flagged too.
- **FR-024**: Reading models MUST happen only on opening the section or on **Read again**, MUST NOT run twice at once, MUST stop at a time limit, and MUST NOT send a prompt.
- **FR-025**: When Copilot CLI cannot be read, the section MUST show the reason in plain words (the integration's own failure message, with a link to Setup → Connections), keep the last list read (marked with its age) and keep ticks and defaults unchanged.
- **FR-026**: Setup → Connections MUST report the same Copilot CLI executable and version that the model list and runs use (follow-up 7 of the 005 decision record).
- **FR-027**: Model choices MUST be stored locally and be available to features 007 and 008 as: the ticked list, the Review default and the Resolve default.

**Product documentation**

- **FR-028**: `docs/product.md` MUST be updated in the same pull request: the open question about the Markdown format is closed with the decision, and 6.4 matches what this feature does.

### Key Entities *(include if feature involves data)*

- **Rule set**: A named group of my rules. Has a name (unique ignoring case), an enabled state, and a scope (all repositories, or a list of selected repositories). Owns zero to 100 rules.
- **Rule**: One review guideline belonging to one rule set. Has a title, a description/rationale, a default severity (blocker, major, minor, nit), an optional file scope (one or more path patterns), an optional good example and an optional bad example (one of each at most).
- **Starter rule set**: A rule set shipped with the app; there are five, all for Katalon tests (FR-012). Read-only; adding one copies it into a normal rule set.
- **Rule set file**: The exported or imported Markdown form of one rule set: format version and name in a small header block, then one section per rule.
- **Effective rules**: The computed result for one repository: the enabled rule sets that apply, their rules, the sets left out with reasons, and any flagged conflicts. Not stored.
- **Model**: One model reported by Copilot CLI: an identifier, a name, a description, a usage cost and a label (auto, custom provider, or ordinary). Not stored except as the last list read.
- **Model settings**: My chosen subset of models shown in the run panel, the Review default, the Resolve default, and when the list was last read.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can create a rule set with three rules in under 3 minutes without help.
- **SC-002**: A user can go from an empty Setup page to a usable, editable rule set by adding a starter set in at most 3 interactions.
- **SC-003**: In 100% of tested cases an exported rule set imports back identical, and in 100% of tested invalid files nothing is created and the message names the problem.
- **SC-004**: For every repository in a test matrix covering all-repository sets, selected-repository sets and disabled sets, the effective rules preview matches the expected rules exactly, and agrees with what the run panel pre-ticks; every duplicate and severity conflict planted in the matrix is flagged and no unrelated pair is.
- **SC-005**: The model list appears within 10 seconds of opening Setup → Models, using no AI run, and all-model, flagged-model and unavailable-Copilot states each show a clear explanation.
- **SC-006**: A user can pick the ticked models and both defaults in under 1 minute, and the choices are still there after restarting the app.
- **SC-007**: No rule text, imported file content or model name is ever displayed as active markup, and no credential appears in the browser, the database or the logs while reading models.
- **SC-008**: The new sections pass the project's accessibility, responsive (375, 768, 1280 px) and aesthetic gates with zero failures.

## Assumptions

- Rule sets, rules and model choices are personal to this user and this machine; there are no shared or team rule sets in v1 and import/export is the only way to hand rules to someone.
- Severity values are the four in product 6.3: blocker, major, minor, nit.
- Rules in a set, and rule sets in the list, are shown in the order they were added (imported sets keep the file's order); there is no manual reordering in v1, and export keeps the order.
- On the first read of the model list no model is ticked; the run panel offers none until I tick some.
- Individual rules cannot be switched off; only whole rule sets can (as in product 6.4). A rule not wanted is edited out or deleted.
- Rule-set scope is not part of the exported file because repositories are machine-specific; an imported set starts enabled and applies to all repositories, and the user can change that afterwards.
- A starter set is written once with the app, kept short (a handful of rules each), and reviewed by the user after adding; nothing updates a copy later.
- Limits: a rule set holds at most 100 rules; names, titles, rationale and examples have length limits chosen in planning and shown in the form; an import file is limited to a modest size.
- When the list cannot be read and none was ever read, the Models section shows no models and explains why; no built-in model list is used to replace Copilot's answer.
- The usage cost label is shown as Copilot reports it, and may be absent.
- Repositories offered for scoping are the ones feature 003 already fetched; adding by name covers any other repository.
- Rule stats (findings, posted, deleted by reason) are feature 009 and are not part of this feature.
- The run panel itself belongs to features 007 and 008; this feature supplies the data it reads (rule sets that apply to a repository, ticked models, defaults).
- Depends on feature 003 (Setup page, repositories list, local database) and feature 005 (Copilot CLI integration and its decision record).
