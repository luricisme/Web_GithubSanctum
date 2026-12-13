# Contract: Setup sections Rule sets and Models

Extends [the Feature 003 Setup page contract](../../003-github-connection-inbox/contracts/setup-page.md).

## Routes

| Route | Section | Notes |
|-------|---------|-------|
| `/setup/rule-sets` | Rule sets | list, New, Add a starter set, Import, Effective rules preview |
| `/setup/rule-sets/[id]` | (editor of one set) | name, enabled, scope, rules; "Back to rule sets" link; `404` state for an unknown id |
| `/setup/rule-sets/[id]/export` | (file) | `GET`, `text/markdown; charset=utf-8`, `Content-Disposition: attachment; filename="<slug>.md"`, `Cache-Control: no-store`; `404` for an unknown id |
| `/setup/models` | Models | list, ticks, two defaults, Read again |

`SETUP_SECTIONS` gains `{ href: "/setup/rule-sets", label: "Rule sets" }` and
`{ href: "/setup/models", label: "Models" }` after Repositories (Connections stays first because the
page opens on it). The editor route keeps "Rule sets" as the current navigation item. Each route has
one `h1`; the shared layout is unchanged.

## Server actions

All in `src/app/setup/rule-sets/actions.ts` and `models/actions.ts`. Every action parses its input with
Zod, answers `{ ok: true, ... } | { ok: false, message }` in plain words (the `ActionResult` of
`actions.ts`), never returns or logs an exception object, uses the same `guarded` wrapper, and calls
`revalidatePath` for the Setup routes it changed. Next's Origin/Host check guards every call. Updates
carry the `version` the caller read; a mismatch answers `{ ok: false, code: "changed" }` with the
message "This changed somewhere else. Reload to see the latest." and changes nothing.

| Action | Input | Result |
|--------|-------|--------|
| `createRuleSet` | `{ name }` | `{ ok, id }` |
| `renameRuleSet` | `{ id, version, name }` | refused when taken (ignoring case), empty or over 80 characters |
| `setRuleSetEnabled` | `{ id, version, enabled }` | |
| `setRuleSetScope` | `{ id, version, scope: "all" } \| { …, scope: "selected", repos: "owner/name"[] }` | `selected` needs 1 to 200 valid repositories |
| `duplicateRuleSet` | `{ id }` | `{ ok, id }` of the copy |
| `deleteRuleSet` | `{ id }` | the UI asks first (inline confirmation); the action does not |
| `saveRule` | `{ ruleSetId, id?, version?, title, severity, rationale, fileScope[], goodExample, badExample }` | field-level `errors: { field: message }` on refusal; 100-rule limit |
| `deleteRule` | `{ id }` | |
| `addStarterSet` | `{ key }` | `{ ok, id }`; unknown key refused |
| `previewRuleSetFile` | `{ text }` | `{ ok, name, ruleCount, warnings[], suggestedName }` or `{ ok: false, problems: { where, message }[] }`; stores nothing |
| `importRuleSetFile` | `{ text, name }` | re-parses; creates the set and rules in one transaction or nothing |
| `previewEffectiveRules` | `{ repo: "owner/name" }` | `EffectiveRules` (data-model.md) |
| `readModelList` | none | `{ ok: true, list, listedAt } \| { ok: false, message, reason }`; single-flight; stores `last_list` on success |
| `saveModelChoices` | `{ ticked: string[], reviewDefault: string \| null, resolveDefault: string \| null }` | each default must be in `ticked`; ticked ids must be in the stored list and enabled; unticking a default is refused with a message |

A model id or repository name is validated by `MODEL_NAME` and the existing owner/name schemas before
it reaches storage or a command line.

## States

Rule sets list: empty (one Hairline figure, text, **New rule set**, **Add a starter set**),
list (row: name, rule count, scope summary "All repositories" or "3 repositories", on/off switch,
Duplicate, Export, Delete), database down (`ServiceDownHelp`).

Editor: rule list with a form for the selected or new rule; field errors under their field and in a
summary linked to the first one; unsaved-changes prompt on leaving (`beforeunload` plus an in-app
link guard); "changed somewhere else" and "no longer exists" notices.

Effective preview: a repository chooser (known repositories plus type-in), then three blocks, **Used**,
**Left out** (with the reason) and **Flags** (duplicate, severity conflict, with links to both rules),
and the fixed sentence "Compared by title and file scope only." When no set is used: "No rules apply.
A run would use general good practice."

Import: file input, then a preview card (name, rule count, warnings), name field prefilled with the
suggestion, **Import** and **Cancel**; problems listed as "Line 14, rule 'X': severity must be blocker,
major, minor or nit."

Models: stored list shown at once with "Read <age> ago", a "Reading…" line while the action runs
(**Read again** disabled), then the fresh list; failure keeps the stored list and shows the message
with a link to Connections; empty list message; "N models left out because their names cannot be used
safely"; rows with tick, name, description, usage (as reported), label (`auto`, `custom provider`),
status text (`No longer offered by Copilot`, `Not enabled for your account`); two selects limited to
ticked, enabled models; a suggestion button "Use <current model> for both" when no default exists;
a line "Review and Resolve cannot run yet: choose both defaults." until both are saved.

All status is text plus icon, never colour alone. Everything the user or Copilot wrote is rendered as
React text, never as HTML or Markdown.
