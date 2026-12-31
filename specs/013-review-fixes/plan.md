# Plan: architecture review fixes

## Decisions

- **Preview fingerprint:** hash of `git diff HEAD`, made in a temporary index; on confirm the staged diff
  must hash the same. For a waiting commit the fingerprint is the commit id.
- **Lock:** the existing run lock file, through `withWorktreeLock`; it fails fast, nothing queues.
- **Run ownership:** partial unique index on `node_id where status = 'running'`, plus `owner_pid`. Migration
  `0008` first marks left-over running rows as interrupted.
- **Limits:** run cap and per-repository clone lock are in memory, so per process.
- **Quick check:** registered in the in-process run registry; the panel polls `getResolveState`.
- **Cycle:** shared low modules moved to `src/server/` or `db/`; a unit test guards it.
- **Finding 13:** only the parts that are the same moved to `src/server/runs/`. The two orchestrations stay.

## Constitution check

I: this spec and plan. VI: see spec. XI: FR-001 and FR-002 tighten it; every write keeps its confirm and log.
XII: worktree, argument arrays and no-force push are unchanged; the quick check still starts only on a button.
XIII: no new credential; database dumps are local files outside the repository. XV: tests use temporary
repositories. No new dependency.
