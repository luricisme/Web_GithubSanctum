import { expect, it } from "vitest";
import { addedLinesSince } from "@/lib/review/since-range";
import {
  partitionReviewAnchors,
  anchorsFromFiles,
  sinceKey,
} from "@/lib/ai/anchor";
import type { ReviewOutput } from "@/lib/ai/output-schema";

const DIFF = `diff --git a/src/a.ts b/src/a.ts
index 111..222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -2,2 +2,3 @@
 two
-three
+THREE
+three and a half
diff --git a/new name.ts b/new name.ts
new file mode 100644
--- /dev/null
+++ b/new name.ts
@@ -0,0 +1,2 @@
+x
+y
diff --git a/gone.ts b/gone.ts
deleted file mode 100644
--- a/gone.ts
+++ /dev/null
@@ -1 +0,0 @@
-bye
`;

it("lists the RIGHT lines added or changed, per file, and nothing for removed lines or files", () => {
  const keys = [...addedLinesSince(DIFF)].sort();
  expect(keys).toEqual(
    [
      sinceKey("src/a.ts", 3),
      sinceKey("src/a.ts", 4),
      sinceKey("new name.ts", 1),
      sinceKey("new name.ts", 2),
    ].sort(),
  );
});

it("returns nothing for an empty diff and ignores a quoted (escaped) file name", () => {
  expect(addedLinesSince("").size).toBe(0);
  const quoted =
    'diff --git "a/\\303\\251.ts" "b/\\303\\251.ts"\n--- "a/\\303\\251.ts"\n+++ "b/\\303\\251.ts"\n@@ -0,0 +1 @@\n+x\n';
  expect(addedLinesSince(quoted).size).toBe(0);
});

it("keeps in a since-last run only findings that end on a line changed since, on the RIGHT side", () => {
  const anchors = anchorsFromFiles([
    {
      path: "src/a.ts",
      previousPath: null,
      changeType: "modified",
      patch: "@@ -1,2 +1,5 @@\n one\n two\n+THREE\n+three and a half\n+five",
    },
  ]);
  const since = addedLinesSince(DIFF);
  const f = (line: number, side: "LEFT" | "RIGHT" = "RIGHT") => ({
    path: "src/a.ts",
    line,
    side,
    severity: "minor",
    rule: null,
    explanation: "e",
    comment: "c",
  });
  const output = {
    findings: [f(3), f(5), f(1), f(2, "LEFT")],
  } as unknown as ReviewOutput;
  const { kept, dropped } = partitionReviewAnchors(output, anchors, {
    sinceRight: since,
  });
  expect(kept.map((x) => x.line)).toEqual([3]);
  expect(dropped.map((d) => [d.line, d.reason])).toEqual([
    [5, "since_range"],
    [1, "since_range"],
    [2, "since_range"],
  ]);
});
