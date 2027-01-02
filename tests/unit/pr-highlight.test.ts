import { describe, expect, it } from "vitest";
import { highlightHunks } from "../../src/lib/pr/highlight";
import { parsePatch } from "../../src/lib/pr/patch";

const lines = (path: string, patch: string) =>
  highlightHunks(path, parsePatch(patch)).flatMap((hunk) => hunk.lines);

describe("highlightHunks", () => {
  it("colours Groovy and keeps every line's text", () => {
    const found = lines(
      "Scripts/a/Script1.groovy",
      '@@ -1,2 +1,2 @@\n import a.b.C\n-def x = "old"\n+def x = 42 // new',
    );
    expect(found[0].tokens).toContainEqual(["keyword", "import"]);
    expect(found[1].tokens).toContainEqual(["string", '"old"']);
    expect(found[2].tokens).toContainEqual(["number", "42"]);
    expect(found[2].tokens).toContainEqual(["comment", "// new"]);
    for (const line of found)
      expect(line.tokens?.map(([, text]) => text).join("")).toBe(line.text);
  });

  it("does not let a removed line's open comment colour the added side", () => {
    const found = lines("a.ts", "@@ -1 +1 @@\n-/* open\n+const a = 1;");
    expect(found[1].tokens).toContainEqual(["keyword", "const"]);
  });

  it("colours each line of a multi-line string", () => {
    const found = lines("a.ts", "@@ -0,0 +1,2 @@\n+const a = `one\n+two`;");
    expect(found[1].tokens?.[0]).toEqual(["string", "two`"]);
  });

  it("leaves an unknown language and a huge patch plain", () => {
    expect(
      lines("a.unknown", "@@ -0,0 +1 @@\n+const a")[0].tokens,
    ).toBeUndefined();
    const huge = `@@ -0,0 +1 @@\n+const a = "${"x".repeat(100_000)}";`;
    expect(lines("a.ts", huge)[0].tokens).toBeUndefined();
  });
});
