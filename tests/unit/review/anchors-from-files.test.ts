import { expect, it } from "vitest";
import {
  anchorsFromFiles,
  isAnchored,
  parseDiffAnchors,
} from "@/lib/ai/anchor";

// The two builders must agree: the review run uses the git diff of the worktree, the submit check
// uses the files GitHub returns (specs/007-ai-review-line-comments/research.md R5).

const MODIFIED = `@@ -1,4 +1,5 @@
 one
-two
+TWO
+two and a half
 three
 four
@@ -20,3 +21,3 @@
 twenty
-twenty-one
+21
 twenty-two`;

const GIT = `diff --git a/src/a.ts b/src/a.ts
index 111..222 100644
--- a/src/a.ts
+++ b/src/a.ts
${MODIFIED}
diff --git a/old/name.ts b/new/name.ts
similarity index 90%
rename from old/name.ts
rename to new/name.ts
--- a/old/name.ts
+++ b/new/name.ts
@@ -1,2 +1,2 @@
 keep
-before
+after
diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1,2 +0,0 @@
-x
-y
diff --git a/fresh.ts b/fresh.ts
new file mode 100644
--- /dev/null
+++ b/fresh.ts
@@ -0,0 +1,2 @@
+a
+b
`;

const FILES = [
  {
    path: "src/a.ts",
    previousPath: null,
    changeType: "modified",
    patch: MODIFIED,
  },
  {
    path: "new/name.ts",
    previousPath: "old/name.ts",
    changeType: "renamed",
    patch: "@@ -1,2 +1,2 @@\n keep\n-before\n+after",
  },
  {
    path: "gone.ts",
    previousPath: null,
    changeType: "deleted",
    patch: "@@ -1,2 +0,0 @@\n-x\n-y",
  },
  {
    path: "fresh.ts",
    previousPath: null,
    changeType: "added",
    patch: "@@ -0,0 +1,2 @@\n+a\n+b",
  },
  { path: "pic.png", previousPath: null, changeType: "modified", patch: null },
] as const;

it("agrees with the git diff parser on every line and path", () => {
  const fromGit = parseDiffAnchors(GIT);
  const fromFiles = anchorsFromFiles(FILES.slice(0, 4).map((f) => ({ ...f })));
  expect([...fromFiles.right.keys()].sort()).toEqual(
    [...fromGit.right.keys()].sort(),
  );
  expect([...fromFiles.left.keys()].sort()).toEqual(
    [...fromGit.left.keys()].sort(),
  );
  expect([...fromFiles.newPaths].sort()).toEqual([...fromGit.newPaths].sort());
  expect([...fromFiles.oldPaths].sort()).toEqual([...fromGit.oldPaths].sort());
});

it("validates positions with isAnchored: added, removed, context and a range in one hunk", () => {
  const anchors = anchorsFromFiles(FILES.map((f) => ({ ...f })));
  const at = (
    path: string,
    side: "LEFT" | "RIGHT",
    line: number,
    startLine?: number,
  ) => isAnchored(anchors, { path, side, line, startLine });
  expect(at("src/a.ts", "RIGHT", 2)).toBe(true); // added
  expect(at("src/a.ts", "LEFT", 2)).toBe(true); // removed
  expect(at("src/a.ts", "RIGHT", 1)).toBe(true); // context
  expect(at("src/a.ts", "RIGHT", 6)).toBe(false); // not in the diff
  expect(at("src/a.ts", "RIGHT", 2, 1)).toBe(true); // range inside one hunk
  expect(at("src/a.ts", "RIGHT", 22, 2)).toBe(false); // range across two hunks
  expect(at("new/name.ts", "RIGHT", 2)).toBe(true); // renamed, new side
  expect(at("old/name.ts", "LEFT", 2)).toBe(true); // renamed, old side
  expect(at("gone.ts", "LEFT", 1)).toBe(true); // deleted file
  expect(at("gone.ts", "RIGHT", 1)).toBe(false);
  expect(at("fresh.ts", "RIGHT", 2)).toBe(true); // added file
  expect(at("fresh.ts", "LEFT", 1)).toBe(false);
});

it("knows a file with no patch but anchors nothing in it", () => {
  const anchors = anchorsFromFiles(FILES.map((f) => ({ ...f })));
  expect(anchors.newPaths.has("pic.png")).toBe(true);
  expect(isAnchored(anchors, { path: "pic.png", side: "RIGHT", line: 1 })).toBe(
    false,
  );
});

it("refuses an unsafe path instead of anchoring it", () => {
  const anchors = anchorsFromFiles([
    {
      path: "../x",
      previousPath: null,
      changeType: "added",
      patch: "@@ -0,0 +1 @@\n+a",
    },
  ]);
  expect(anchors.right.size).toBe(0);
});
