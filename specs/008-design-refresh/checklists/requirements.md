# Specification Quality Checklist: Design Refresh

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-12-15
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Notes

Validated in 2 passes on 2026-12-15. First pass found three gaps, all fixed in the spec:

- Two breakpoints were written "about 1360px" and "about 1024px", which a test cannot check. They are now exact (below 1360px, below 1024px).
- FR-024 (own-comment form in the margin) and FR-025 (note stays in view for a tall range) were SHOULD requirements with no acceptance scenario. They now have scenarios 9 and 10 of User Story 2.
- Scope was only implied. An explicit **Out of scope** list was added to Assumptions.

Judgement calls a reviewer may want to look at:

- **Fonts and pixel sizes** appear in FR-001 and FR-002. They are the design requirement the user decided, not a coding choice, so they were kept. No language, framework or API is named.
- **Developer-facing requirements** (FR-026 to FR-029: token file, design.md, automated checks) are written for the developer because Constitution III and VIII require them, as in feature 002. User Stories 1 to 4 are written for the reviewer.
- **SC-009** is a qualitative check by the user (easier to read side by side), because readability is the goal of the feature and has no single number; SC-001 to SC-008 are measurable.
- **Assumption on Drafts**: the link stays in the inbox, which is how the app already works. It is recorded so the user can reverse it.
- **Roadmap**: docs/product.md was amended (new row 008, D23, renumbered 009 and 010, D11 and D20 updated). No other file referenced those numbers.

Analysis pass (`/speckit-analyze`, 2026-12-15) found 21 points across spec, plan and tasks; all are fixed in the documents:

- Spec: US1 scenario 4 now follows the large-area rule of FR-005; FR-005 names the AI edge line as the one non-neutral border; FR-006 says the border shows in forced-colours mode; FR-013 adds the product mark and says the bar is not sticky; FR-015 allows a second line for the occasional options; FR-018 adds the legend; FR-022 and scenario 7 say **Files (n)**; FR-027 allows a longer Tab-order list; SC-001 is stated per kind of text; Assumptions keep the 10-row inbox rule.
- Plan and research: the 10-row rule (R13), the non-sticky bar (R5) and the `--nav-h` token; the list of changed tests gains the Tab-order test.
- Tasks: new tasks for the 21st MCP attempt, the monospace sweep of paths, branches and commit ids, the split of the margin layout into placement and drawing, and an automated forced-colours and reduced-motion spec; T052 now updates the Tab-order list; the inbox density and no-notes width are specified.


## Implementation notes (2026-12-15)

What changed while building, beyond the documents above:

- **Outdated threads** sit at the bottom of a file's margin, after the last note that has a line (contracts/margin-notes.md). At the top they pushed every other note away from its line.
- **FR-024 is deferred**: the form for my own comment opens under its line, as before; the note it creates moves to the margin. The form has no line range for the layout to measure until it is saved.
- **The theme toggle's visible text is the constant "Dark theme"** (a moon or sun icon and `aria-pressed` show the state). A visible word that changes with the theme broke the accessible name (axe `label-content-name-mismatch`).
- **The inbox row is 56px** (`lg:h-14`) so ten rows still fit on a 1280×800 screen under the 3rem bar. `tests/e2e/inbox.spec.ts` was not edited.
- **Focus ring**: it appears at once (no transition) and is near-black inside pastel notices and a ticked chip, where the page's near-white ring would have been 1.3:1 in dark mode.
- **Hallmark REFLEX 23** (accent share of the screen) is waived in the `globals.css` stamp with its reason: the share is the butter pastel of state notices and pending chips, each with an icon and a word.
- **Tests rewritten because their rule was replaced** (never loosened) are listed in plan.md: code wrapping, the file list as a rail or "Files (n)" button, the thread panel as a closed strip on the Files tab, and the Tab stops the top bar adds. Stateful specs were only ever run at 1280px; at 375px and 768px a few of them still fail for reasons that predate this feature.
- **Visual baselines** were regenerated once through `npm run test:visual:update` and checked with `npm run test:visual:podman`. One view (`empty-unconnected`, 375px) has a 1000-pixel tolerance: two disabled selects anti-alias their text slightly differently between runs.
- **INP** with 50 margin notes is 120 ms (limit 200). Lighthouse CI passes on all ten pages.

Decisions still open for the user (SC-009), each with the choice made:

1. **Vietnamese letters**: Figtree has 35 of 67 of them; no extra font was added. Be Vietnam Pro can be added as a per-letter fallback (research R1).
2. **Split layout**: notes stay under their line, because two code columns plus a margin leave about 30 characters each (research R4).
3. **Text on pastel**: near-black, as the spec says, rather than the tinted text of the mockup (research R3).
