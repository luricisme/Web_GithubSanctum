import { describe, expect, it } from "vitest";
import { normalisePattern, overlaps } from "@/lib/rules/patterns";

describe("normalisePattern", () => {
  it.each([
    ["*.groovy", "*.groovy"],
    ["  src/api/**  ", "src/api/**"],
    ["src\\api\\**", "src/api/**"],
    ["**/*.ts", "**/*.ts"],
    ["a?.js", "a?.js"],
  ])("accepts %s", (input, expected) => {
    expect(normalisePattern(input)).toEqual({ ok: true, pattern: expected });
  });

  it.each([
    "",
    "   ",
    "/etc/passwd",
    "C:/x",
    "c:\\x",
    "../x",
    "a/../b",
    "a,b",
    "a`b",
    "{a,b}",
    "[ab]",
    "!a",
    'a"b',
    "a\u0000b",
    "a".repeat(201),
  ])("refuses %j", (input) => {
    expect(normalisePattern(input).ok).toBe(false);
  });

  it("accepts a pattern of exactly 200 characters", () => {
    expect(normalisePattern("a".repeat(200)).ok).toBe(true);
  });
});

describe("overlaps", () => {
  it("treats an empty scope as all files", () => {
    expect(overlaps([], ["*.ts"])).toBe(true);
    expect(overlaps(["*.ts"], [])).toBe(true);
    expect(overlaps([], [])).toBe(true);
  });
  it("needs an identical pattern otherwise", () => {
    expect(overlaps(["*.ts", "*.js"], ["*.js"])).toBe(true);
    expect(overlaps(["*.ts"], ["*.js"])).toBe(false);
  });
});
