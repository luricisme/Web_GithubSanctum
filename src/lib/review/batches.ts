// A large PR is reviewed in batches of files (specs/007-ai-review-line-comments/research.md R3):
// files in PR order, a batch grows until its diff text would pass the budget. Pure.

export type BatchFile = {
  path: string;
  previousPath: string | null;
  changeType: "added" | "modified" | "deleted" | "renamed";
  /** GitHub's patch; null for a binary or too-large file, which cannot be reviewed line by line. */
  patch: string | null;
};

export type BatchEntry = {
  file: BatchFile;
  /** The file's diff is cut at the budget (a file larger than a whole batch). */
  truncated: boolean;
};

export type Batches = {
  batches: BatchEntry[][];
  /** Files reviewed only in part because their diff was cut. */
  partialFiles: number;
  /** Paths left out because the run would pass `max` batches: ask the user to limit the files. */
  overflow: string[];
  /** Paths with no text diff at all (binary, too large for GitHub, renamed only). */
  noDiff: string[];
};

export function splitIntoBatches(
  files: readonly BatchFile[],
  budget: number,
  max: number,
): Batches {
  const noDiff: string[] = [];
  const all: BatchEntry[][] = [];
  let current: BatchEntry[] = [];
  let used = 0;
  const flush = () => {
    if (current.length > 0) all.push(current);
    current = [];
    used = 0;
  };
  for (const file of files) {
    if (file.patch === null || file.patch.trim() === "") {
      noDiff.push(file.path);
      continue;
    }
    const size = file.patch.length;
    if (size > budget) {
      flush();
      all.push([{ file, truncated: true }]);
      continue;
    }
    if (used + size > budget) flush();
    current.push({ file, truncated: false });
    used += size;
  }
  flush();
  const kept = all.slice(0, max);
  const overflow = all
    .slice(max)
    .flatMap((batch) => batch.map((e) => e.file.path));
  return {
    batches: kept,
    partialFiles: kept.flat().filter((entry) => entry.truncated).length,
    overflow,
    noDiff,
  };
}
