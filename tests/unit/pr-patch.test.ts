import { describe, expect, it } from "vitest";
import { pairForSplit, parsePatch } from "@/lib/pr/patch";

describe("parsePatch", () => {
  it("numbers context, removed and added lines on both sides", () => {
    const [hunk] = parsePatch(
      "@@ -3,4 +3,4 @@ function a() {\n keep\n-old\n+new\n keep2",
    );
    expect(hunk.section).toBe("function a() {");
    expect(hunk.lines).toEqual([
      { kind: "context", oldLine: 3, newLine: 3, text: "keep" },
      { kind: "remove", oldLine: 4, newLine: null, text: "old" },
      { kind: "add", oldLine: null, newLine: 4, text: "new" },
      { kind: "context", oldLine: 5, newLine: 5, text: "keep2" },
    ]);
  });

  it("keeps the `No newline at end of file` note without a number", () => {
    const [hunk] = parsePatch(
      "@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file",
    );
    expect(hunk.lines.map((line) => line.kind)).toEqual([
      "remove",
      "note",
      "add",
      "note",
    ]);
    expect(hunk.lines[1]).toMatchObject({
      oldLine: null,
      newLine: null,
      text: "\\ No newline at end of file",
    });
  });

  it("reads additions-only and deletions-only hunks", () => {
    const [added] = parsePatch("@@ -0,0 +1,2 @@\n+a\n+b");
    expect(added.lines.map((line) => [line.oldLine, line.newLine])).toEqual([
      [null, 1],
      [null, 2],
    ]);
    const [removed] = parsePatch("@@ -1,2 +0,0 @@\n-a\n-b");
    expect(removed.lines.map((line) => [line.oldLine, line.newLine])).toEqual([
      [1, null],
      [2, null],
    ]);
  });

  it("reads several hunks, each with its own numbering", () => {
    const hunks = parsePatch(
      "@@ -1,2 +1,2 @@\n a\n-b\n+c\n@@ -20,2 +30,2 @@\n x\n-y\n+z",
    );
    expect(hunks).toHaveLength(2);
    expect(hunks[1].lines[0]).toMatchObject({ oldLine: 20, newLine: 30 });
  });

  it("returns no hunks for an empty patch and ignores text before the first header", () => {
    expect(parsePatch("")).toEqual([]);
    expect(parsePatch("diff --git a/x b/x\n--- a\n+++ b")).toEqual([]);
  });

  it("treats a bare empty line in a hunk as an empty context line", () => {
    const [hunk] = parsePatch("@@ -1,3 +1,3 @@\n a\n\n c");
    expect(hunk.lines[1]).toEqual({
      kind: "context",
      oldLine: 2,
      newLine: 2,
      text: "",
    });
  });

  it("keeps a sign-looking text intact and does not treat it as a header", () => {
    const [hunk] = parsePatch(
      "@@ -1,2 +1,2 @@\n- @@ -9 +9 @@ not a header\n+ ++ text",
    );
    expect(hunk.lines.map((line) => line.text)).toEqual([
      " @@ -9 +9 @@ not a header",
      " ++ text",
    ]);
  });

  it("parses 3,000 lines in under 50 ms", () => {
    const body = Array.from({ length: 3000 }, (_, i) =>
      i % 3 === 0 ? `-old ${i}` : i % 3 === 1 ? `+new ${i}` : ` same ${i}`,
    ).join("\n");
    const patch = `@@ -1,3000 +1,3000 @@\n${body}`;
    parsePatch(patch); // warm up
    const started = performance.now();
    const [hunk] = parsePatch(patch);
    expect(hunk.lines).toHaveLength(3000);
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe("pairForSplit", () => {
  const lines = (patch: string) => parsePatch(patch)[0].lines;
  const texts = (rows: ReturnType<typeof pairForSplit>) =>
    rows.map((row) => [row.left?.text ?? null, row.right?.text ?? null]);

  it("shows context on both sides", () => {
    expect(texts(pairForSplit(lines("@@ -1,1 +1,1 @@\n same")))).toEqual([
      ["same", "same"],
    ]);
  });

  it("puts a removed run next to the added run that follows it", () => {
    const rows = pairForSplit(lines("@@ -1,2 +1,2 @@\n-a\n-b\n+c\n+d"));
    expect(texts(rows)).toEqual([
      ["a", "c"],
      ["b", "d"],
    ]);
  });

  it("pads the shorter side when the runs are unequal", () => {
    expect(
      texts(pairForSplit(lines("@@ -1,3 +1,1 @@\n-a\n-b\n-c\n+x"))),
    ).toEqual([
      ["a", "x"],
      ["b", null],
      ["c", null],
    ]);
    expect(
      texts(pairForSplit(lines("@@ -1,1 +1,3 @@\n-a\n+x\n+y\n+z"))),
    ).toEqual([
      ["a", "x"],
      [null, "y"],
      [null, "z"],
    ]);
  });

  it("keeps additions-only and deletions-only runs on their own side", () => {
    expect(texts(pairForSplit(lines("@@ -0,0 +1,1 @@\n+a")))).toEqual([
      [null, "a"],
    ]);
    expect(texts(pairForSplit(lines("@@ -1,1 +0,0 @@\n-a")))).toEqual([
      ["a", null],
    ]);
  });

  it("separates change blocks by the context between them", () => {
    const rows = pairForSplit(lines("@@ -1,4 +1,4 @@\n-a\n+b\n mid\n-c\n+d"));
    expect(texts(rows)).toEqual([
      ["a", "b"],
      ["mid", "mid"],
      ["c", "d"],
    ]);
  });

  it("gives a note the whole row, and adds no line to the count", () => {
    const rows = pairForSplit(
      lines("@@ -1 +1 @@\n-a\n+b\n\\ No newline at end of file"),
    );
    expect(rows).toHaveLength(2);
    expect(rows[1].left?.kind).toBe("note");
    expect(rows[1].right?.kind).toBe("note");
  });

  it("returns no rows for no lines", () => {
    expect(pairForSplit([])).toEqual([]);
  });
});
