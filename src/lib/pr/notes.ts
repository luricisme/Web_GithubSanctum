// Margin notes of one file (feature 008, specs/008-design-refresh/data-model.md "Margin note" and
// contracts/margin-notes.md). Pure functions: given the notes a file has (GitHub threads and draft
// comments alike) and the rows of its diff, they give each note its number and label and each row the
// notes whose range holds it. Nothing here reads the DOM or the draft store.

export type NoteSource = "github" | "ai" | "mine";
export type NoteSide = "left" | "right";

/** One row of the diff in the order it is shown. */
export type DiffRow = { oldLine: number | null; newLine: number | null };

export type NoteInput = {
  id: string;
  source: NoteSource;
  /** `left` notes use the old line numbers, `right` notes the new ones. */
  side: NoteSide;
  startLine: number;
  endLine: number;
  /** Tie-break between notes that start on the same row: smaller is older. */
  order: number;
};

export type Note = NoteInput & {
  /** Its number in the file, 1 to N, in the order of the diff. */
  n: number;
  /** "Line 9" or "Lines 9 to 10". */
  label: string;
  /** Indexes of the diff rows its range holds, in order. */
  rowIdx: number[];
  firstRow: number;
  lastRow: number;
};

export type RowNotes = { ids: string[]; first: string[]; last: string[] };

/** One line: "Line N". Several: "Lines N to M" (the project's copy rule allows no dash). */
export const lineLabel = (startLine: number, endLine: number): string =>
  startLine === endLine
    ? `Line ${endLine}`
    : `Lines ${startLine} to ${endLine}`;

function rowsHolding(input: NoteInput, rows: readonly DiffRow[]): number[] {
  const held: number[] = [];
  rows.forEach((row, index) => {
    const line = input.side === "left" ? row.oldLine : row.newLine;
    if (line !== null && line >= input.startLine && line <= input.endLine)
      held.push(index);
  });
  return held;
}

/**
 * Numbers the notes that have a row in this diff, by the position of their first row and then by
 * creation order. A note whose lines are not in the diff is returned as `unplaced` and has no number.
 */
export function computeNotes(
  inputs: readonly NoteInput[],
  rows: readonly DiffRow[],
): { notes: Note[]; unplaced: NoteInput[] } {
  const placed: Omit<Note, "n">[] = [];
  const unplaced: NoteInput[] = [];
  for (const input of inputs) {
    const rowIdx = rowsHolding(input, rows);
    if (rowIdx.length === 0) {
      unplaced.push(input);
      continue;
    }
    placed.push({
      ...input,
      label: lineLabel(input.startLine, input.endLine),
      rowIdx,
      firstRow: rowIdx[0],
      lastRow: rowIdx[rowIdx.length - 1],
    });
  }
  placed.sort(
    (a, b) =>
      a.firstRow - b.firstRow || a.order - b.order || a.id.localeCompare(b.id),
  );
  return { notes: placed.map((note, i) => ({ ...note, n: i + 1 })), unplaced };
}

/** For each diff row: the notes whose range holds it, and which of them start or end on it. */
export function rowNotes(notes: readonly Note[], rowCount: number): RowNotes[] {
  const marks: RowNotes[] = Array.from({ length: rowCount }, () => ({
    ids: [],
    first: [],
    last: [],
  }));
  for (const note of notes) {
    for (const index of note.rowIdx) marks[index].ids.push(note.id);
    marks[note.firstRow].first.push(note.id);
    marks[note.lastRow].last.push(note.id);
  }
  return marks;
}
