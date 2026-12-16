import type { LoadedIssue } from "./schema";

// Which loaded issues one review batch lists (spec FR-019, research R6). Pure.

type Tied = Pick<
  LoadedIssue,
  "key" | "origin" | "linkedFrom" | "sourceFiles" | "openDefect"
>;

/**
 * An issue is in a batch when one of its source files is in it, or when it has none. An issue reached by a
 * link follows the source files of the issue it hangs off. Open defects first, then found, then linked, each
 * group by key.
 */
export function issuesForBatch<T extends Tied>(
  issues: readonly T[],
  batchPaths: readonly string[],
): T[] {
  const inBatch = new Set(batchPaths);
  const byKey = new Map(issues.map((issue) => [issue.key, issue]));
  const filesOf = (issue: Tied): readonly string[] => {
    if (issue.sourceFiles.length > 0 || !issue.linkedFrom)
      return issue.sourceFiles;
    return byKey.get(issue.linkedFrom.key)?.sourceFiles ?? [];
  };
  const rank = (issue: Tied) =>
    issue.openDefect ? 0 : issue.origin === "found" ? 1 : 2;
  return issues
    .filter((issue) => {
      const files = filesOf(issue);
      return files.length === 0 || files.some((f) => inBatch.has(f));
    })
    .sort((a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key));
}
