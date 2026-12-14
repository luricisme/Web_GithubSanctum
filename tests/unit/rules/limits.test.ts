import { describe, expect, it } from "vitest";
import * as limits from "@/lib/rules/limits";

describe("limits", () => {
  it("match research.md R9", () => {
    expect(limits.MAX_RULE_SETS).toBe(50);
    expect(limits.MAX_RULES_PER_SET).toBe(100);
    expect(limits.MAX_NAME).toBe(80);
    expect(limits.MAX_TITLE).toBe(120);
    expect(limits.MAX_TEXT).toBe(2000);
    expect(limits.MAX_PATTERNS).toBe(20);
    expect(limits.MAX_PATTERN).toBe(200);
    expect(limits.MAX_REPOS).toBe(200);
    expect(limits.MAX_FILE_BYTES).toBe(262144);
    expect(limits.SEVERITIES).toEqual(["blocker", "major", "minor", "nit"]);
  });
});
