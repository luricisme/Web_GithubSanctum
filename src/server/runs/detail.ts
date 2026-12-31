/** Adds the stored detail of a failure (the changed files of the worktree) to its message. */
export const withDetail = <T extends { message: string }>(
  view: T,
  detail: string | null,
): T =>
  detail ? { ...view, message: `${view.message} Changed: ${detail}` } : view;
