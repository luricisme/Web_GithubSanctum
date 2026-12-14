import { expect, it } from "vitest";
import { matchesScope } from "@/lib/rules/match";

it("covers every file when the scope is empty", () => {
  expect(matchesScope("src/a.ts", [])).toBe(true);
});

it("matches a pattern without a slash against the file name at any depth", () => {
  expect(matchesScope("a.groovy", ["*.groovy"])).toBe(true);
  expect(matchesScope("src/deep/er/a.groovy", ["*.groovy"])).toBe(true);
  expect(matchesScope("src/a.groovy.bak", ["*.groovy"])).toBe(false);
  expect(matchesScope("src/a.ts", ["*.groovy"])).toBe(false);
});

it("matches a pattern with a slash from the repository root", () => {
  expect(matchesScope("src/api/a.ts", ["src/api/**"])).toBe(true);
  expect(matchesScope("src/api/v1/a.ts", ["src/api/**"])).toBe(true);
  expect(matchesScope("lib/src/api/a.ts", ["src/api/**"])).toBe(false);
  expect(matchesScope("src/api/a.ts", ["src/*/a.ts"])).toBe(true);
  expect(matchesScope("src/api/v1/a.ts", ["src/*/a.ts"])).toBe(false);
  expect(matchesScope("src/api/v1/a.ts", ["src/**/a.ts"])).toBe(true);
  expect(matchesScope("src/a.ts", ["src/**/a.ts"])).toBe(true);
});

it("treats ? as one character and a trailing slash as a folder", () => {
  expect(matchesScope("src/a1.ts", ["src/a?.ts"])).toBe(true);
  expect(matchesScope("src/a12.ts", ["src/a?.ts"])).toBe(false);
  expect(matchesScope("src/api/x/y.ts", ["src/api/"])).toBe(true);
  expect(matchesScope("src/apiary/y.ts", ["src/api/"])).toBe(false);
});

it("is case-sensitive and matches when any pattern does", () => {
  expect(matchesScope("src/A.TS", ["*.ts"])).toBe(false);
  expect(matchesScope("src/a.ts", ["*.groovy", "*.ts"])).toBe(true);
});

it("never throws or hangs on hostile patterns and paths", () => {
  const started = Date.now();
  const path = `${"a/".repeat(200)}${"b".repeat(200)}`;
  expect(matchesScope(path, ["**/**/**/**/**/**/**/x"])).toBe(false);
  expect(matchesScope("b".repeat(5000), ["*a*a*a*a*a*a*a*a*b"])).toBe(false);
  expect(matchesScope("", ["*"])).toBe(false);
  expect(matchesScope("a/b", ["**"])).toBe(true);
  expect(Date.now() - started).toBeLessThan(1000);
});
