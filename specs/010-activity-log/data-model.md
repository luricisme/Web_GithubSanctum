# Data model

No schema change. Read only.

- `activity_entries`: all columns; from `detail` only `reason` or `status` (failed rows) and
  `commitOid` (pushed commits). Type filter:
  commits = `commit_pushed`; reviews = `review_submitted`, `pending_review_deleted`;
  replies = `thread_reply`, `pr_comment`; resolved = `thread_resolved`;
  local = `clone`, `worktree_prepared`, `quick_check`.
- `finding_outcomes` + `draft_comments` (`source = 'ai'`): a finding is its comment id (a row with no
  comment id counts alone). Precedence: posted > fixed > latest row. No row = not sent. Outcomes
  `dismissed`, `replaced`, `left_unposted` = not sent. Findings with no rule title are skipped.
