import { describe, expect, it } from "vitest";
import { fileTree, treeOrder, type TreeNode } from "@/lib/pr/tree";

const show = (nodes: TreeNode[], depth = 0): string[] =>
  nodes.flatMap((node) =>
    node.kind === "file"
      ? [`${"  ".repeat(depth)}${node.name}#${node.index}`]
      : [
          `${"  ".repeat(depth)}${node.name}/`,
          ...show(node.children, depth + 1),
        ],
  );

describe("fileTree", () => {
  it("nests files under their folders and keeps a root file at the top level", () => {
    expect(show(fileTree(["README.md", "src/a.ts", "src/lib/b.ts"]))).toEqual([
      "README.md#0",
      "src/",
      "  a.ts#1",
      "  lib/",
      "    b.ts#2",
    ]);
  });

  it("joins a folder that holds only one folder, but not one that also holds a file", () => {
    const tree = fileTree(["src/main/java/A.java", "src/main/java/B.java"]);
    expect(show(tree)).toEqual(["src/main/java/", "  A.java#0", "  B.java#1"]);
    expect(tree[0]).toMatchObject({ path: "src/main/java" });
    expect(show(fileTree(["a/x.ts", "a/b/c/y.ts"]))).toEqual([
      "a/",
      "  x.ts#0",
      "  b/c/",
      "    y.ts#1",
    ]);
  });

  it("gives the order of the tree when the files of a folder are not together", () => {
    const tree = fileTree(["a/1.ts", "b/2.ts", "a/3.ts"]);
    expect(treeOrder(tree)).toEqual([0, 2, 1]);
  });

  it("keeps odd names apart: no confusion with object keys or empty parts", () => {
    expect(show(fileTree(["__proto__/a", "constructor/b", "x//c"]))).toEqual([
      "__proto__/",
      "  a#0",
      "constructor/",
      "  b#1",
      "x//",
      "  c#2",
    ]);
  });

  it("holds 3,000 files", () => {
    const paths = Array.from({ length: 3000 }, (_, i) => `m${i % 50}/f${i}.ts`);
    expect(treeOrder(fileTree(paths))).toHaveLength(3000);
  });
});
