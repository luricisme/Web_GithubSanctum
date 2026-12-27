# Research

| Decision | Rationale | Rejected |
|---|---|---|
| Offset paging with `?page=` and Older/Newer links | Trivial; fast enough at 10,000 rows on the `activity_entries_at` index | Cursor paging |
| Filters as a GET form and `searchParams` | Works without client code; survives reload (FR-005) | Client-side filtering (would load every row) |
| Rule stats counted in TypeScript from two narrow selects | One place for the precedence rule, unit-testable | A SQL view or a stats table (needs a migration) |
| Rule identity is the recorded (set name, rule title) | Outcomes store no rule id (D20) | Adding rule ids to old rows |
