# Research: Setup: Rule Sets and Models

No `NEEDS CLARIFICATION` was left in the plan. Each decision below was checked against the code
that exists on `main` (features 003 to 005).

## R1. Reuse, add no dependency

- **Decision**: build on `listModels()` and `parseAcpModels` (005), the Setup shell and
  `SETUP_SECTIONS` (003), the server-action pattern in `src/app/setup/actions.ts` (Zod in,
  `ActionResult` out, `guarded` wrapper, no exception text returned), `known_repositories` and the
  `RepoPicker` / `AddByName` pattern. Add only the shadcn `textarea`.
- **Rationale**: the spec needs forms, lists and a file download; none needs a library. A glob
  matcher is not needed yet: this feature validates and compares patterns, and matching a pattern
  to changed files belongs to 007.
- **Alternatives**: a glob library (`picomatch`) now, rejected as unused weight until 007; a
  Markdown library for the rule file, rejected because the format is a fixed, tiny grammar
  ([contracts/rule-set-file.md](./contracts/rule-set-file.md)) that a hand parser reads exactly.

## R2. Storage shape

- **Decision**: tables `rule_sets`, `rule_set_repos`, `rules`, `model_settings` in migration
  `0003_rules_models` ([data-model.md](./data-model.md)). Ordering is the serial `id` (the spec
  assumes order of addition and no reordering); a rule set's name is unique through
  `lower(name)`; deleting a set cascades to its rules and repositories. Rows carry `version` and an
  update names the version it read; zero rows updated means "changed elsewhere" (spec edge case:
  two tabs).
- **Rationale**: relational rows keep the limits and uniqueness as database facts, like
  `scope_rules` in 003. A jsonb blob per set would make a rename race and per-rule edits rewrite
  the set.
- **Alternatives**: one jsonb document per set (loses uniqueness and per-rule concurrency);
  `position` columns (needed only if reordering is ever added).

## R3. One effective-rules function

- **Decision**: `effectiveRules(sets, "owner/name")` in `src/lib/rules/effective.ts` is pure.
  A set is used when it is enabled and (scope is `all` or the repository is in its list, compared
  ignoring case); otherwise it is left out with the reason `off` or `other_repositories`. The same
  function gives 007 and 008 the sets to pre-tick ([contracts/run-panel-handoff.md](./contracts/run-panel-handoff.md)).
- **Rationale**: SC-004 requires the preview to equal what a run uses; one function makes that true
  by construction and one unit test table proves it.
- **Alternatives**: SQL-side filtering (two sources of truth).

## R4. Conflicts are deterministic

- **Decision** (clarification 2026-12-13, option A): among the rules of the used sets, two rules
  conflict when their **normalised titles** are equal and their **file scopes overlap**.
  Normalised title: Unicode NFKC, lower-cased, runs of whitespace collapsed to one space, trimmed.
  Scopes overlap when either rule has no file scope, or they share at least one identical
  normalised pattern. Kind: `duplicate` when severities are equal, `severity_conflict` otherwise.
  Pairs are reported, at most 50 shown with a "and N more" line.
- **Rationale**: free, instant, no premium request, no extra Copilot call in Setup.
- **Known limit**: two patterns that match the same files but are written differently
  (`src/**` and `src/**/*`) are not seen as overlapping; and contradictions in meaning are not
  seen. The preview says it compares titles and file scopes. *shortcut: identical-pattern overlap
  only; upgrade if 007 adds a matcher.*

## R5. The rule set file

Full grammar in [contracts/rule-set-file.md](./contracts/rule-set-file.md). Choices that make the
round trip lossless and the file readable without the app:

- A header block between `---` lines with `sanctum-rule-set: 1` and `name: "<JSON string>"`
  (JSON quoting survives colons and quotes). Unknown keys are ignored and reported as a warning,
  so a later shared version can add fields (closes product open question 11).
- One `## <title>` section per rule, a list line `- severity: major`, an optional
  `- files: ["*.groovy", "src/api/**"]` (a JSON array, so no comma or backtick problem), the
  rationale as plain text, then optional `### Good example` and `### Bad example` with a fenced
  block whose fence is longer than any backtick run inside.
- Rationale lines that begin with `#` (after any number of backslashes) get one extra backslash on
  export and lose one on import, so a rationale can contain headings without being cut.
- Text is normalised on save (CRLF to LF, trailing whitespace of the whole text trimmed), so
  export then import reproduces the stored values exactly (SC-003).
- **Alternatives**: YAML frontmatter with a parser dependency (rejected, R1); JSON (not readable
  by a teammate); one file per rule (hard to hand over).

## R6. Reading the model list

- **Decision**: the Models page is a server component that sends the **stored** state at once
  (ticks, defaults, last list, its read time). A client component then calls the server action
  `readModelList` on mount and on **Read again**. On the server the action is **single-flight**
  (a second call while one runs joins it) and has the 005 limits. On success the list and
  `listed_at` are stored; on failure nothing stored changes and the plain message is returned.
- **Fixture stack**: when `fixtureToolsPath` is set (as `readConfig` already does for
  `copilot-config`), the read takes its text from the canned entry `copilot-models` (the
  `session/new` result as JSON) through the tool runner and the same `parseAcpModels`; a missing or
  failing entry gives the same failure states as a real failure. No test starts the real Copilot.
- **Flags**: computed in the pure `src/lib/models/settings.ts` from the stored list: a ticked
  model or a default absent from the last good list is `no_longer_offered`; a model with
  `enabled === false` is shown, cannot be ticked and is `not_enabled`. With no stored list nothing
  can be flagged.
- **`parseAcpModels`** gets one addition: it also returns `skipped`, the number of ids it dropped
  because they cannot be a safe `--model` value, which the page shows as a one-line note. Existing
  005 tests keep passing (the field is added, nothing removed).
- **Defaults** are never saved for me; `currentModelId` from Copilot is offered as a one-click
  suggestion. A `CHECK` keeps each default inside the ticked list.
- **Alternatives**: read inside the server render (blocks the first HTML for 4 to 5 s); cache with
  a freshness window (extra state for little gain); a built-in typed list (the spec chose none).

## R7. Connections and the resolved executable

- **Decision**: add `src/server/connections/copilot-status.ts` with `copilotStatus()`: in the
  fixture stack it calls 003's `checkCopilot` (canned runner, unchanged); otherwise it calls 005's
  `checkCopilot()` and maps the result to `CopilotStatus`, which gains `path` on `installed` and a
  `too_old` kind (`copilotText` gets its words). The Connections page and its Check again action
  switch to it.
- **Rationale**: closes follow-up 7 of the 005 decision record (the row could show another
  version than runs use) without touching 005's code. 003's file stays, so there is no import cycle
  (`copilot-check.ts` already imports `readConfig` from it).
- **Alternatives**: edit 003's `checkCopilot` to call 005's (creates a cycle).

## R8. Delete, import and starters

- Delete is inline and two-step in the row: the first press opens a confirmation sentence naming
  the set and its rule count, the second deletes. No dialog dependency.
- Import is stateless: `previewRuleSetFile(text)` parses and returns the set name, rule count and
  warnings (nothing stored); `importRuleSetFile(text, name)` parses again on the server and creates
  the set in one transaction, or nothing. The browser only reads the file as text (client check at
  256 KiB, the server checks again). A name that is taken is suggested as `Name (2)`, editable.
- Starter sets are typed data in `src/lib/rules/starters.ts`, one since 2027-01-01
  ("Katalon - Align manual with automation script"), with about five to eight rules in English and no real
  repository names or PR text. Adding one creates a normal set through the same store function as
  Import; a repeat gets `Name (2)`.

## R9. Limits (the spec defers them to planning)

| What | Limit | Why |
|------|-------|-----|
| Rule sets | 50 | far beyond personal use; keeps the preview instant |
| Rules per set | 100 | spec |
| Set name | 80 characters | a list row stays on one line |
| Rule title | 120 characters | becomes a comment heading later |
| Rationale | 2000 characters | rule text goes into prompts (007) |
| Each example | 2000 characters | same |
| File-scope patterns | 20 per rule, 200 characters each | |
| Selected repositories | 200 per set | |
| Import file | 256 KiB | |

A file-scope pattern is valid when, after trimming and turning `\` into `/`, it is not empty, has
no leading `/` or drive letter, no `..` segment, no control character, none of `,`, `` ` ``, `{`,
`}`, `[`, `]`, `!`, `"`, and only characters a path or `*`, `**`, `?` can carry. A pattern is stored
in that normalised form. The match semantics (gitignore-style `**`) are 007's; this feature only
promises the syntax is a safe subset.
