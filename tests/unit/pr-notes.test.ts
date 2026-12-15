import { describe, expect, it } from "vitest";
import {
  computeNotes,
  lineLabel,
  rowNotes,
  type DiffRow,
  type NoteInput,
} from "@/lib/pr/notes";

// Feature 008 (specs/008-design-refresh/contracts/margin-notes.md "Labels and numbers", data-model.md
// "Margin note"): numbers follow the order of the diff, GitHub threads and draft comments share one
// sequence, a range is labelled "Lines N to M", and each code row knows the notes whose range holds it.

// The diff of a file in the order it is shown: old line, new line.
const rows: DiffRow[] = [
  { oldLine: 8, newLine: 8 }, // 0
  { oldLine: 9, newLine: null }, // 1 removed
  { oldLine: null, newLine: 9 }, // 2
  { oldLine: null, newLine: 10 }, // 3
  { oldLine: 10, newLine: 11 }, // 4
  { oldLine: 11, newLine: 12 }, // 5
];

const note = (over: Partial<NoteInput> & Pick<NoteInput, "id">): NoteInput => ({
  source: "github",
  side: "right",
  startLine: 9,
  endLine: 9,
  order: 1,
  ...over,
});

describe("lineLabel", () => {
  it("says Line N for one line and Lines N to M for a range, with no dash", () => {
    expect(lineLabel(9, 9)).toBe("Line 9");
    expect(lineLabel(9, 10)).toBe("Lines 9 to 10");
    expect(lineLabel(9, 10)).not.toMatch(/[-–—]/);
  });
});

describe("computeNotes", () => {
  it("numbers notes 1..n in the order of the diff", () => {
    const { notes } = computeNotes(
      [
        note({ id: "late", startLine: 11, endLine: 11 }),
        note({ id: "early", startLine: 8, endLine: 8 }),
        note({ id: "middle", startLine: 10, endLine: 10 }),
      ],
      rows,
    );
    expect(notes.map((n) => [n.id, n.n])).toEqual([
      ["early", 1],
      ["middle", 2],
      ["late", 3],
    ]);
  });

  it("shares one sequence between GitHub threads and draft comments, ties by creation order", () => {
    const { notes } = computeNotes(
      [
        note({
          id: "draft",
          source: "ai",
          startLine: 9,
          endLine: 9,
          order: 20,
        }),
        note({
          id: "thread",
          source: "github",
          startLine: 9,
          endLine: 9,
          order: 10,
        }),
      ],
      rows,
    );
    expect(notes.map((n) => n.id)).toEqual(["thread", "draft"]);
    expect(notes.map((n) => n.n)).toEqual([1, 2]);
  });

  it("orders by position in the diff, not by raw line number, across the two sides", () => {
    const { notes } = computeNotes(
      [
        note({ id: "new-9", side: "right", startLine: 9, endLine: 9 }),
        note({ id: "old-9", side: "left", startLine: 9, endLine: 9 }),
      ],
      rows,
    );
    // The removed line (old 9) is shown before the added line (new 9).
    expect(notes.map((n) => n.id)).toEqual(["old-9", "new-9"]);
  });

  it("labels a range and records its first and last row", () => {
    const { notes } = computeNotes(
      [note({ id: "range", startLine: 9, endLine: 10 })],
      rows,
    );
    expect(notes[0]).toMatchObject({
      label: "Lines 9 to 10",
      firstRow: 2,
      lastRow: 3,
      n: 1,
    });
  });

  it("returns a note with no line in the diff as unplaced and unnumbered", () => {
    const { notes, unplaced } = computeNotes(
      [
        note({ id: "gone", startLine: 99, endLine: 99 }),
        note({ id: "here", startLine: 8, endLine: 8 }),
      ],
      rows,
    );
    expect(unplaced.map((n) => n.id)).toEqual(["gone"]);
    expect(notes.map((n) => n.id)).toEqual(["here"]);
    expect(notes[0].n).toBe(1);
  });
});

describe("rowNotes", () => {
  it("lists, for each row, the notes whose range holds it and where a range starts and ends", () => {
    const { notes } = computeNotes(
      [
        note({ id: "range", startLine: 9, endLine: 10 }),
        note({ id: "one", startLine: 11, endLine: 11 }),
      ],
      rows,
    );
    const marks = rowNotes(notes, rows.length);
    expect(marks[2]).toEqual({ ids: ["range"], first: ["range"], last: [] });
    expect(marks[3]).toEqual({ ids: ["range"], first: [], last: ["range"] });
    // A one-line note starts and ends on its row.
    expect(marks[4]).toEqual({ ids: ["one"], first: ["one"], last: ["one"] });
    expect(marks[0]).toEqual({ ids: [], first: [], last: [] });
  });

  it("puts a note on every row of its range, and two notes on the same row", () => {
    const { notes } = computeNotes(
      [
        note({ id: "a", startLine: 9, endLine: 10 }),
        note({ id: "b", startLine: 10, endLine: 10, order: 2 }),
      ],
      rows,
    );
    const marks = rowNotes(notes, rows.length);
    expect(marks[3].ids.sort()).toEqual(["a", "b"]);
  });
});
