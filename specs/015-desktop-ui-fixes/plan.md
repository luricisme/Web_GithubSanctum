# Plan: desktop UI fixes

**Spec**: [spec.md](spec.md) | **Issues**: [issues.md](issues.md) | **Date**: 2027-01-01

## Approach

| FR | Change |
|---|---|
| 001 | `inbox/PrRow.tsx`: the title is the same `Link` as "Open in app" |
| 002 | one rule in the base layer of `globals.css` |
| 003, 007, 008 | new `review/RunFields.tsx` (Model, Rule sets, Instruction) used by both panels; new `ui/popover.tsx` on the installed `radix-ui` |
| 004 | the file grid of `pr/FilesView.tsx` breaks out of the page container with one CSS class; `--container` is unchanged |
| 005 | pure `lib/pr/tree.ts` (paths to tree and order), `pr/FileList.tsx` with native `<details>`, `pr/CurrentFile.tsx` marks the file in view |
| 006 | `pr/MarginLayout.tsx` becomes `pr/NoteLinks.tsx` (only the highlight); the margin rules and the tokens nobody uses any more go |
| 009 | delete the quick check files and their uses; migration `0009` drops both tables |

## UI Plan

| Component | Source | Tokens | Hairline |
|---|---|---|---|
| `RunFields`, `RuleSetPicker` | project (existing `Label`, `Select`, `Textarea`, `Button`) | existing | no |
| `ui/popover` | shadcn pattern on `radix-ui` | `paper-3`, `rule`, `shadow-pop` | no |
| `FileList` tree | project; icons from lucide-react | existing, icons in ink with a word | no |

No token value is added or changed. `--note-w` and `--leader-w` are removed with the margin, and `design.md` says
the same.

## Constitution Check

- I: this spec. II, III: existing foundation, tokens only. IV: sloplint on the inbox, PR and Setup pages.
- V: no figure. VI: native `<details>`, labelled icons, Radix focus handling, axe on the changed states.
- VII, VIII: the three widths plus 1920px; unit tests for the tree, e2e for each FR, new visual baselines.
- XI, XII, XV: no new write, no Copilot change; a project command no longer runs at all; fixtures only.
- XIII: the migration only drops the two quick check tables; the backup before a migration is unchanged.
- XIV: not touched.
