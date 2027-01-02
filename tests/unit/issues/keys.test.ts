import { describe, expect, it } from "vitest";
import { findKeys } from "@/lib/issues/keys";

const none = { branch: "", title: "", body: "" };
const patchOf = (...rows: string[]) => ["@@ -1,3 +1,4 @@", ...rows].join("\n");
const keysOf = (input: Parameters<typeof findKeys>[0]) =>
  findKeys(input).keys.map((k) => k.key);

describe("findKeys: file names (priority 1)", () => {
  it("takes every key of the last segment that holds one", () => {
    expect(
      keysOf({ ...none, files: [{ path: "tc/ABC-7-AUTO-9.tc", patch: null }] }),
    ).toEqual(["ABC-7", "AUTO-9"]);
  });
  it("falls back to a parent folder name", () => {
    expect(
      keysOf({
        ...none,
        files: [{ path: "Scripts/x/ABC-7-Some/Script1.groovy", patch: null }],
      }),
    ).toEqual(["ABC-7"]);
  });
  it("gives nothing for a path with no key", () => {
    expect(
      keysOf({ ...none, files: [{ path: "Modules/Payment.tc", patch: null }] }),
    ).toEqual([]);
  });
  it("expands a joined prefix into each key", () => {
    expect(
      keysOf({ ...none, files: [{ path: "x/nlx-1-2-uat.md", patch: null }] }),
    ).toEqual(["NLX-1", "NLX-2"]);
  });
  it("takes a project key longer than Jira's default of 10 characters", () => {
    const path = "Scripts/LONGPROJECT-7/Script1.groovy";
    expect(keysOf({ ...none, files: [{ path, patch: null }] })).toEqual([
      "LONGPROJECT-7",
    ]);
    expect(
      keysOf({
        ...none,
        files: [],
        body: "https://example.invalid/browse/LONGPROJECT-7",
      }),
    ).toEqual(["LONGPROJECT-7"]);
  });
  it("ignores a key-looking tail that is too long", () => {
    expect(
      keysOf({
        ...none,
        files: [{ path: "ABCDEFGHIJKLMNOPQRSTU-7.md", patch: null }],
      }),
    ).toEqual([]);
  });
});

describe("findKeys: diff lines (priority 2)", () => {
  const files = (row: string) => [
    { path: "src/a.groovy", patch: patchOf(" context", row, " tail") },
  ];
  it("reads added lines only", () => {
    expect(keysOf({ ...none, files: files("+// AUTO-5: workaround") })).toEqual(
      ["AUTO-5"],
    );
    expect(keysOf({ ...none, files: files("-// AUTO-5: workaround") })).toEqual(
      [],
    );
    expect(keysOf({ ...none, files: files(" // AUTO-5 in context") })).toEqual(
      [],
    );
  });
});

describe("findKeys: branch, title, body (priority 3)", () => {
  it("reads branch and title, upper-casing", () => {
    expect(
      keysOf({
        files: [],
        branch: "feature/abc-12-x",
        title: "Maintain (AUTO-11): thing",
        body: "",
      }),
    ).toEqual(["ABC-12", "AUTO-11"]);
  });
  it("reads only browse links of the body, not prose", () => {
    expect(
      keysOf({
        files: [],
        branch: "",
        title: "",
        body: "Uses UTF-8 and SHA-256. See https://example.invalid/browse/ABC-9 and utf-8.",
      }),
    ).toEqual(["ABC-9"]);
  });
  it("drops PR-n and REVIEW-n", () => {
    expect(
      keysOf({
        files: [],
        branch: "PR-3 review-4 AUTO-1",
        title: "",
        body: "",
      }),
    ).toEqual(["AUTO-1"]);
  });
});

describe("findKeys: merging and the limit", () => {
  it("keeps one entry per key with every source and the lowest priority", () => {
    const { keys } = findKeys({
      files: [{ path: "tc/ABC-7.tc", patch: patchOf("+// ABC-7 again") }],
      branch: "",
      title: "fix ABC-7",
      body: "",
    });
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatchObject({ key: "ABC-7", priority: 1 });
    expect(keys[0].sources).toEqual(["tc/ABC-7.tc", "diff", "title"]);
  });
  it("orders by priority, then discovery", () => {
    expect(
      keysOf({
        files: [{ path: "tc/AAA-1.tc", patch: patchOf("+// BBB-2") }],
        branch: "CCC-3",
        title: "",
        body: "",
      }),
    ).toEqual(["AAA-1", "BBB-2", "CCC-3"]);
  });
  it("keeps the first 20 in priority order and counts the rest", () => {
    const files = Array.from({ length: 25 }, (_, i) => ({
      path: `tc/ABC-${i + 1}.tc`,
      patch: null,
    }));
    const result = findKeys({ ...none, files });
    expect(result.keys).toHaveLength(20);
    expect(result.keys[0].key).toBe("ABC-1");
    expect(result.keys[19].key).toBe("ABC-20");
    expect(result.leftOut).toBe(5);
  });
});
