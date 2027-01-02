// A file's `patch` (GitHub's unified diff, without the file header) as hunks of numbered lines, and
// the pairing of those lines for the split layout (research R5). Pure and fast: a 3,000-line patch
// parses in a few milliseconds.

export type DiffLineKind = "context" | "add" | "remove" | "note";

export type SyntaxKind = "keyword" | "string" | "number" | "comment" | "title";
export type Token = [kind: SyntaxKind | null, text: string];

export type DiffLine = {
  kind: DiffLineKind;
  // Line numbers in the old and new file; null where the line does not exist on that side.
  oldLine: number | null;
  newLine: number | null;
  // The line without its leading sign; for a note, the whole text (`\ No newline at end of file`).
  text: string;
  // `text` cut into coloured pieces (lib/pr/highlight.ts); absent when the line is plain.
  tokens?: Token[];
};

export type Hunk = {
  header: string;
  // The text after the second `@@` (often the enclosing function), possibly empty.
  section: string;
  lines: DiffLine[];
};

const HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?(.*)$/;

export function parsePatch(patch: string): Hunk[] {
  const hunks: Hunk[] = [];
  let hunk: Hunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  for (const raw of patch.split("\n")) {
    const header = HEADER.exec(raw);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[2]);
      hunk = { header: raw, section: header[3], lines: [] };
      hunks.push(hunk);
      continue;
    }
    // Text before the first hunk header is not part of any hunk.
    if (!hunk) continue;
    const sign = raw[0];
    const text = raw.slice(1);
    if (sign === "+") {
      hunk.lines.push({ kind: "add", oldLine: null, newLine, text });
      newLine += 1;
    } else if (sign === "-") {
      hunk.lines.push({ kind: "remove", oldLine, newLine: null, text });
      oldLine += 1;
    } else if (sign === "\\") {
      hunk.lines.push({
        kind: "note",
        oldLine: null,
        newLine: null,
        text: raw,
      });
    } else if (sign === " " || raw === "") {
      // GitHub can drop the single space of an empty context line.
      hunk.lines.push({ kind: "context", oldLine, newLine, text });
      oldLine += 1;
      newLine += 1;
    }
  }
  // A patch ends with a newline that is not an empty context line.
  const last = hunks[hunks.length - 1];
  if (last && patch.endsWith("\n")) {
    const tail = last.lines[last.lines.length - 1];
    if (tail?.kind === "context" && tail.text === "") last.lines.pop();
  }
  return hunks;
}

export type SplitRow = { left: DiffLine | null; right: DiffLine | null };

/**
 * The lines of one hunk as rows of two sides: context on both, and each run of removed lines next
 * to the run of added lines that follows it (the shorter side is padded with empty cells). A note
 * takes the whole row, on both sides.
 */
export function pairForSplit(lines: readonly DiffLine[]): SplitRow[] {
  const rows: SplitRow[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    if (line.kind === "context" || line.kind === "note") {
      rows.push({ left: line, right: line });
      index += 1;
      continue;
    }
    const removed: DiffLine[] = [];
    const added: DiffLine[] = [];
    while (index < lines.length && lines[index].kind === "remove") {
      removed.push(lines[index]);
      index += 1;
    }
    while (index < lines.length && lines[index].kind === "add") {
      added.push(lines[index]);
      index += 1;
    }
    for (let i = 0; i < Math.max(removed.length, added.length); i += 1) {
      rows.push({ left: removed[i] ?? null, right: added[i] ?? null });
    }
  }
  return rows;
}
