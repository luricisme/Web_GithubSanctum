import { existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseDiffAnchors } from "@/lib/ai/anchor";
import {
  parseRunOutput,
  stripFence,
  sanitiseStrings,
} from "@/lib/ai/output-schema";
import { validateAnswer } from "@/server/ai/answer";
import { computeAnchors } from "@/server/ai/diff";
import { ensureWorktree } from "@/server/ai/worktree";
import type { Anchors } from "@/lib/ai/anchor";
import type { Worktree } from "@/lib/ai/types";
import {
  makeWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

const finding = (over: Record<string, unknown> = {}) => ({
  path: "a.txt",
  line: 2,
  side: "RIGHT",
  severity: "minor",
  rule: null,
  explanation: "Because.",
  comment: "Please change.",
  ...over,
});
const review = (findings: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ findings, ...extra });
const reason = (r: {
  ok: boolean;
  failure?: { reason: string; detail?: string };
}) => (r.ok ? "ok" : `${r.failure!.reason}: ${r.failure!.detail}`);

describe("parseRunOutput, review (O1, O3)", () => {
  it("O1 accepts a finding, a range, all four severities, rule null or named, with and without a suggestion", () => {
    const findings = [
      finding(),
      finding({
        line: 5,
        startLine: 3,
        rule: "No magic numbers",
        suggestion: "const x = 1;",
      }),
      ...["blocker", "major", "minor", "nit"].map((severity) =>
        finding({ severity }),
      ),
      finding({ side: "LEFT", line: 1 }),
    ];
    const result = parseRunOutput(
      "review",
      review(findings, { summary: "ok" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.findings).toHaveLength(7);
    expect(parseRunOutput("review", review([])).ok).toBe(true);
  });

  it("accepts the JSON inside one code fence and nothing else around it", () => {
    const body = review([finding()]);
    expect(parseRunOutput("review", `\`\`\`json\n${body}\n\`\`\``).ok).toBe(
      true,
    );
    expect(parseRunOutput("review", `  \n${body}\n  `).ok).toBe(true);
    expect(stripFence("```\nx\n```")).toBe("x");
    expect(parseRunOutput("review", `Here you go:\n${body}`).ok).toBe(false);
    expect(parseRunOutput("review", `${body}\nHope that helps.`).ok).toBe(
      false,
    );
    expect(
      parseRunOutput("review", `\`\`\`json\n${body}\n\`\`\`\nand more`).ok,
    ).toBe(false);
  });

  it("O3 rejects each kind of bad answer with the rule and the path, and never echoes content", () => {
    const secret = "SECRET-CONTENT-THAT-MUST-NOT-APPEAR";
    const bad: [string, string, RegExp][] = [
      ["not JSON", `this is prose ${secret}`, /not one valid JSON value/],
      [
        "truncated",
        review([finding()]).slice(0, 40),
        /not one valid JSON value/,
      ],
      ["two objects", `${review([])}${review([])}`, /not one valid JSON value/],
      ["array", JSON.stringify([finding()]), /answer: invalid_type/],
      [
        "wrong type",
        review([finding({ line: "two" })]),
        /findings\.0\.line: invalid_type/,
      ],
      [
        "unknown severity",
        review([finding({ severity: "critical" })]),
        /findings\.0\.severity: invalid_value/,
      ],
      [
        "unknown side",
        review([finding({ side: "UP" })]),
        /findings\.0\.side: invalid_value/,
      ],
      [
        "startLine after line",
        review([finding({ startLine: 9, line: 2 })]),
        /findings\.0\.startLine: startLine_after_line/,
      ],
      [
        "suggestion on LEFT",
        review([finding({ side: "LEFT", suggestion: "x" })]),
        /findings\.0\.suggestion: suggestion_on_left/,
      ],
      [
        "long comment",
        review([finding({ comment: "x".repeat(4001) })]),
        /findings\.0\.comment: too_big/,
      ],
      [
        "empty explanation",
        review([finding({ explanation: "" })]),
        /findings\.0\.explanation: too_small/,
      ],
      [
        "extra field",
        review([finding({ extra: secret })]),
        /findings\.0: unrecognized_keys/,
      ],
      [
        "too many findings",
        review(Array.from({ length: 501 }, () => finding())),
        /findings: too_big/,
      ],
      [
        "missing findings",
        JSON.stringify({ summary: secret }),
        /findings: invalid_type/,
      ],
    ];
    for (const [name, text, rule] of bad) {
      const result = parseRunOutput("review", text);
      expect(result.ok, name).toBe(false);
      if (!result.ok) {
        expect(result.failure.reason, name).toBe("invalid_output");
        expect(result.failure.detail, name).toMatch(rule);
        expect(result.failure.detail ?? "", name).not.toContain(secret);
        expect((result.failure.detail ?? "").length, name).toBeLessThan(200);
      }
    }
  });

  it("rejects nesting over 20 levels and an answer that is too large", () => {
    let deep: unknown = {};
    for (let i = 0; i < 25; i += 1) deep = { a: deep };
    expect(reason(parseRunOutput("review", JSON.stringify(deep)))).toMatch(
      /nested too deeply/,
    );
    expect(
      reason(parseRunOutput("review", "x".repeat(4 * 1024 * 1024 + 1))),
    ).toMatch(/too large/);
  });
});

describe("parseRunOutput, fix (feature 009)", () => {
  const edits = [{ path: "a.txt", find: "a", replace: "b" }];
  const change = (over: Record<string, unknown> = {}) => ({
    ref: "thread:t1",
    explanation: "Fixed.",
    reply: "Changed a to b.",
    noChangeNeeded: false,
    edits,
    ...over,
  });
  const parse = (proposals: unknown[]) =>
    parseRunOutput("fix", JSON.stringify({ proposals }));

  it("accepts a change with edits, a created file and one with no change needed", () => {
    expect(
      parse([
        change(),
        change({ ref: "thread:t3", edits: [{ path: "n.txt", create: "x" }] }),
        {
          ref: "comment:t2",
          explanation: "Already fine.",
          noChangeNeeded: true,
          reply: "This is intended.",
        },
      ]).ok,
    ).toBe(true);
  });

  it("rejects a diff, a missing reply, unknown keys, empty find and bad edit shapes", () => {
    for (const proposal of [
      change({ edits: undefined, diff: "--- a" }),
      change({ reply: undefined }),
      change({ extra: 1 }),
      change({ edits: [{ path: "a", find: "", replace: "b" }] }),
      change({ edits: [{ path: "a", find: "x" }] }),
      change({ edits: [] }),
      change({ ref: "" }),
      { ref: "t", explanation: "x", reply: "r", noChangeNeeded: true, edits },
    ])
      expect(parse([proposal]).ok).toBe(false);
  });

  it("limits the edits per proposal and the proposals per answer", () => {
    const many = Array.from({ length: 31 }, () => edits[0]);
    expect(parse([change({ edits: many })]).ok).toBe(false);
    const proposals = Array.from({ length: 21 }, (_, i) =>
      change({ ref: `thread:${i}` }),
    );
    expect(parse(proposals).ok).toBe(false);
  });

  it("removes control characters from the strings it accepts", () => {
    const parsed = parse([change({ explanation: "ok\u0007" })]);
    expect(parsed.ok).toBe(true);
  });
});

describe("parseDiffAnchors", () => {
  // The real diff of pull request #2 of the draft test repository.
  const REAL = [
    "diff --git a/src/cart.js b/src/cart.js",
    "index ae160c6..27f8043 100644",
    "--- a/src/cart.js",
    "+++ b/src/cart.js",
    "@@ -9,7 +9,7 @@ export function addItem(cart, name, price, quantity = 1) {",
    " ",
    " export function total(cart) {",
    "   let sum = 0;",
    "-  for (let i = 0; i < cart.items.length - 1; i++) {",
    "+  for (let i = 0; i < cart.items.length; i++) {",
    "     sum += cart.items[i].price * cart.items[i].quantity;",
    "   }",
    "   return sum;",
    "diff --git a/test/cart.test.js b/test/cart.test.js",
    "index 381698f..a8a51da 100644",
    "--- a/test/cart.test.js",
    "+++ b/test/cart.test.js",
    '@@ -5,3 +5,8 @@ import { createCart, addItem, total } from "../src/cart.js";',
    ' test("total of an empty cart is zero", () => {',
    "   assert.equal(total(createCart()), 0);",
    " });",
    "+",
    '+test("total counts every item", () => {',
    '+  const cart = addItem(addItem(createCart(), "pen", 2, 3), "book", 10);',
    "+  assert.equal(total(cart), 16);",
    "+});",
    "",
  ].join("\n");

  it("collects context, added and removed lines per side and the touched files", () => {
    const a = parseDiffAnchors(REAL);
    expect([...a.newPaths].sort()).toEqual([
      "src/cart.js",
      "test/cart.test.js",
    ]);
    expect([...a.oldPaths].sort()).toEqual([
      "src/cart.js",
      "test/cart.test.js",
    ]);
    expect(a.right.has("src/cart.js\u000012")).toBe(true); // the added line
    expect(a.left.has("src/cart.js\u000012")).toBe(true); // the removed line
    expect(a.right.has("src/cart.js\u00009")).toBe(true); // a context line
    expect(a.right.has("src/cart.js\u00006")).toBe(false); // outside every hunk
    expect(a.right.has("test/cart.test.js\u000012")).toBe(true);
    expect(a.left.has("test/cart.test.js\u000012")).toBe(false);
  });

  it("handles renames, deletions, additions, binary files and names with spaces", () => {
    const diff = [
      "diff --git a/old.txt b/new.txt",
      "similarity index 90%",
      "rename from old.txt",
      "rename to new.txt",
      "--- a/old.txt",
      "+++ b/new.txt",
      "@@ -1,2 +1,2 @@",
      " keep",
      "-was",
      "+is",
      "diff --git a/gone.txt b/gone.txt",
      "deleted file mode 100644",
      "--- a/gone.txt",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-bye",
      "diff --git a/dir with space/x.txt b/dir with space/x.txt",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/dir with space/x.txt\t",
      "@@ -0,0 +1 @@",
      "+hello",
      "diff --git a/img.png b/img.png",
      "Binary files a/img.png and b/img.png differ",
      "",
    ].join("\n");
    const a = parseDiffAnchors(diff);
    expect(a.newPaths.has("new.txt")).toBe(true);
    expect(a.oldPaths.has("old.txt")).toBe(true);
    expect(a.right.has("new.txt\u00002")).toBe(true);
    expect(a.left.has("old.txt\u00002")).toBe(true);
    expect(a.oldPaths.has("gone.txt")).toBe(true);
    expect(a.newPaths.has("gone.txt")).toBe(false);
    expect(a.left.has("gone.txt\u00001")).toBe(true);
    expect(a.newPaths.has("dir with space/x.txt")).toBe(true);
    expect(a.right.has("dir with space/x.txt\u00001")).toBe(true);
    expect(a.right.size + a.left.size).toBeGreaterThan(0);
  });
});

describe("validateAnswer against a real PR diff (O3, O4)", () => {
  let world: World;
  let worktree: Worktree;
  let anchors: Anchors;

  beforeAll(async () => {
    world = makeWorld();
    publishPullRef(world, 7, world.featSha);
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error(made.failure.reason);
    worktree = made.value;
    const computed = await computeAnchors(worktree, worktree.target);
    if (!computed.ok) throw new Error(computed.failure.reason);
    anchors = computed.value;
  });
  afterAll(() => world.cleanup());

  const check = (findings: unknown[], extra: Record<string, unknown> = {}) =>
    validateAnswer("review", review(findings), {
      worktree,
      anchors,
      filesChanged: [],
      ...extra,
    });

  it("computes the anchors of the world's PR: b.txt added, a.txt changed on line 2", () => {
    expect(anchors.newPaths.has("b.txt")).toBe(true);
    expect(anchors.newPaths.has("a.txt")).toBe(true);
    expect(anchors.right.has("a.txt\u00002")).toBe(true);
    expect(anchors.right.has("b.txt\u00001")).toBe(true);
    expect(anchors.newPaths.has("README.md")).toBe(false);
  });

  it("O1 accepts findings on changed lines, normalises a Windows path and removes control characters", async () => {
    const result = await check([
      finding({ path: "a.txt", line: 2, comment: "ok\u0007\u0000 done" }),
      finding({ path: "b.txt", line: 1 }),
      finding({ path: "a.txt", line: 1, startLine: 1 }),
    ]);
    expect(reason(result)).toBe("ok");
    if (result.ok) expect(result.value.findings[0].comment).toBe("ok done");
    const windows = await check([finding({ path: ".\\b.txt", line: 1 })]);
    expect(windows.ok && windows.value.findings[0].path).toBe("b.txt");
  });

  it("O4 drops an unsafe path, a file the PR did not change, and a line that is not in the diff (feature 007)", async () => {
    const cases: [string, unknown, string][] = [
      ["absolute", finding({ path: "/etc/passwd" }), "path_unsafe"],
      [
        "drive letter",
        finding({ path: "C:\\Windows\\win.ini" }),
        "path_unsafe",
      ],
      ["dot dot", finding({ path: "../x.txt" }), "path_unsafe"],
      ["NUL", finding({ path: "a.txt\u0000x" }), "path_unsafe"],
      ["UNC", finding({ path: "\\\\server\\share\\x" }), "path_unsafe"],
      [
        "untouched file",
        finding({ path: "README.md", line: 1 }),
        "path_not_in_pr",
      ],
      [
        "line outside the diff",
        finding({ path: "a.txt", line: 50 }),
        "line_not_in_diff",
      ],
      [
        "wrong side",
        finding({ path: "b.txt", line: 1, side: "LEFT" }),
        "path_not_in_pr",
      ],
    ];
    for (const [name, f, why] of cases) {
      const result = await check([f]);
      expect(result.ok, name).toBe(true);
      if (result.ok) {
        expect(result.value.findings, name).toEqual([]);
        expect(
          result.value.dropped.map((d) => d.reason),
          name,
        ).toEqual([why]);
      }
    }
    // lines 1 and 2 of a.txt are both in one hunk: a range over them is kept
    const range = await check([
      finding({ path: "a.txt", line: 2, startLine: 1 }),
    ]);
    expect(range.ok && range.value.findings).toHaveLength(1);
    const spans = await check([
      finding({ path: "b.txt", line: 1, startLine: 1 }),
      finding({ path: "a.txt", line: 3, startLine: 1 }),
    ]);
    expect(spans.ok && spans.value.findings).toHaveLength(1);
    expect(spans.ok && spans.value.dropped).toEqual([
      { path: "a.txt", line: 3, side: "RIGHT", reason: "line_not_in_diff" },
    ]);
  });

  it("a dropped entry never carries the model's text, and an unsafe path is not echoed", async () => {
    const result = await check([
      finding({
        path: "../../secret ghp_abcdefghijklmnopqrstuvwxyz",
        comment: "SECRET",
      }),
    ]);
    expect(JSON.stringify(result.ok && result.value.dropped)).not.toMatch(
      /secret|SECRET|ghp_/,
    );
  });

  it("drops only the bad finding, even among good ones, and keeps their order", async () => {
    const result = await check([
      finding({ path: "b.txt", line: 1, comment: "first" }),
      finding({ line: 99 }),
      finding({ path: "b.txt", line: 1, comment: "third" }),
    ]);
    expect(result.ok && result.value.findings.map((f) => f.comment)).toEqual([
      "first",
      "third",
    ]);
    expect(result.ok && result.value.dropped).toHaveLength(1);
  });

  it("still rejects the whole answer when one finding has a structure error", async () => {
    const result = await check([
      finding({ path: "b.txt", line: 1 }),
      finding({ severity: "huge" }),
    ]);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.failure.reason).toBe("invalid_output");
  });

  it("O4 drops a path whose file is a symbolic link leaving the worktree", async () => {
    const outside = join(world.root, "secret.txt");
    writeFileSync(outside, "secret");
    mkdirSync(join(worktree.path, "x"), { recursive: true });
    try {
      symlinkSync(outside, join(worktree.path, "x", "link.txt"));
    } catch {
      return; // symbolic links need a privilege on some Windows machines
    }
    const forged: Anchors = {
      newPaths: new Set(["x/link.txt"]),
      oldPaths: new Set(),
      right: new Map([["x/link.txt\u00001", 1]]),
      left: new Map(),
    };
    const result = await validateAnswer(
      "review",
      review([finding({ path: "x/link.txt", line: 1 })]),
      {
        worktree,
        anchors: forged,
        filesChanged: [],
      },
    );
    expect(result.ok && result.value.findings).toEqual([]);
    expect(result.ok && result.value.dropped.map((d) => d.reason)).toEqual([
      "outside_worktree",
    ]);
  });

  it("a review answer needs anchors", async () => {
    const result = await validateAnswer("review", review([]), {
      worktree,
      filesChanged: [],
    });
    expect(result.ok === false && result.failure.reason).toBe("internal");
  });

  it("a fix answer: refs must be ones that were sent; unanswered refs fail on their own", async () => {
    const text = JSON.stringify({
      proposals: [
        {
          ref: "thread:t1",
          explanation: "Fixed.",
          reply: "r",
          noChangeNeeded: true,
        },
      ],
    });
    const ok = await validateAnswer("fix", text, {
      worktree,
      filesChanged: [],
      refs: ["thread:t1", "thread:t2"],
    });
    expect(ok.ok && ok.value.proposals.map((p) => p.ref)).toEqual([
      "thread:t1",
    ]);
    expect(ok.ok && ok.value.failed).toEqual([
      { ref: "thread:t2", reason: "no_answer" },
    ]);
    const unknown = await validateAnswer("fix", text, {
      worktree,
      filesChanged: [],
      refs: ["thread:t2"],
    });
    expect(unknown.ok === false && unknown.failure.detail).toMatch(
      /not one of the ids/,
    );
    const twice = JSON.stringify({
      proposals: [JSON.parse(text).proposals[0], JSON.parse(text).proposals[0]],
    });
    expect(
      (
        await validateAnswer("fix", twice, {
          worktree,
          filesChanged: [],
          refs: ["thread:t1"],
        })
      ).ok,
    ).toBe(false);
  });

  it("a fix answer: edits are checked against the real files, one proposal at a time", async () => {
    writeFileSync(join(worktree.path, "e1.txt"), "alpha\nbeta\nbeta\n");
    const proposal = (ref: string, edits: unknown[]) => ({
      ref,
      explanation: "x",
      reply: "r",
      noChangeNeeded: false,
      edits,
    });
    const text = JSON.stringify({
      proposals: [
        proposal("thread:ok", [
          { path: "e1.txt", find: "alpha", replace: "ALPHA" },
        ]),
        proposal("thread:missing", [
          { path: "e1.txt", find: "zzz", replace: "y" },
        ]),
        proposal("thread:twice", [
          { path: "e1.txt", find: "beta", replace: "y" },
        ]),
        proposal("thread:exists", [{ path: "e1.txt", create: "x" }]),
        proposal("thread:new", [{ path: "dir/new.txt", create: "hello" }]),
        proposal("thread:unsafe", [
          { path: "../x.txt", find: "a", replace: "b" },
        ]),
        proposal("thread:nofile", [
          { path: "nope.txt", find: "a", replace: "b" },
        ]),
      ],
    });
    const result = await validateAnswer("fix", text, {
      worktree,
      filesChanged: [],
      refs: [
        "thread:ok",
        "thread:missing",
        "thread:twice",
        "thread:exists",
        "thread:new",
        "thread:unsafe",
        "thread:nofile",
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.proposals.map((p) => p.ref)).toEqual([
      "thread:ok",
      "thread:new",
    ]);
    expect(result.value.proposals[0].changes).toEqual([
      { path: "e1.txt", after: "ALPHA\nbeta\nbeta\n", created: false },
    ]);
    expect(result.value.proposals[1].changes).toEqual([
      { path: "dir/new.txt", after: "hello", created: true },
    ]);
    expect(result.value.failed).toEqual([
      { ref: "thread:missing", reason: "find_not_found" },
      { ref: "thread:twice", reason: "find_ambiguous" },
      { ref: "thread:exists", reason: "file_exists" },
      { ref: "thread:unsafe", reason: "unsafe_path" },
      { ref: "thread:nofile", reason: "find_not_found" },
    ]);
    expect(existsSync(join(worktree.path, "dir"))).toBe(false); // validation writes nothing
  });
});

describe("sanitiseStrings", () => {
  it("removes control characters except newline and tab, deep inside", () => {
    expect(sanitiseStrings({ a: ["x\u0007y\n\tz", { b: "\u0000q" }] })).toEqual(
      { a: ["xy\n\tz", { b: "q" }] },
    );
  });
});
