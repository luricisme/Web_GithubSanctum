// The old lines a suggestion block replaces, taken from the thread's `diffHunk` (the hunk ends at
// the commented line). Only lines that exist on the new side count: a suggestion edits the file as
// it is in the pull request, never lines it removed. An empty list means "cannot be derived".

export function removedLinesFromHunk(diffHunk: string, count = 1): string[] {
  if (count < 1) return [];
  const lines = diffHunk
    .split("\n")
    .filter((line) => !line.startsWith("@@") && !line.startsWith("\\"))
    .filter((line) => line.startsWith(" ") || line.startsWith("+"))
    .map((line) => line.slice(1));
  return lines.slice(-count);
}

/** The lines of a suggestion fence: a final newline is not an extra empty line. */
export function suggestionLines(text: string): string[] {
  const body = text.endsWith("\n") ? text.slice(0, -1) : text;
  return body === "" ? [] : body.split("\n");
}
