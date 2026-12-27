import { describe, expect, it } from "vitest";
import { isScriptWrapper, parseQuickCheck } from "@/lib/resolve/command";

describe("parseQuickCheck", () => {
  it("splits a plain command into program and arguments", () => {
    expect(parseQuickCheck("node scripts/check.mjs --fast")).toEqual({
      ok: true,
      argv: ["node", "scripts/check.mjs", "--fast"],
    });
  });

  it("keeps quoted text as one argument, including shell characters inside quotes", () => {
    expect(
      parseQuickCheck(
        `powershell -NoProfile -Command "npm test && npm run lint"`,
      ),
    ).toEqual({
      ok: true,
      argv: [
        "powershell",
        "-NoProfile",
        "-Command",
        "npm test && npm run lint",
      ],
    });
    expect(parseQuickCheck("node 'a b.mjs'")).toEqual({
      ok: true,
      argv: ["node", "a b.mjs"],
    });
  });

  it.each([
    "npm test && npm run lint",
    "a | b",
    "a; b",
    "a > out.txt",
    "a < in.txt",
    "echo %PATH%",
    "echo $HOME",
    "echo `x`",
    "a ^ b",
    "a & b",
    "NODE_ENV=test node x.js",
  ])("refuses shell syntax: %s", (text) => {
    const result = parseQuickCheck(text);
    expect(result.ok).toBe(false);
  });

  it("refuses an empty command, an unclosed quote and a very long one", () => {
    expect(parseQuickCheck("   ").ok).toBe(false);
    expect(parseQuickCheck('node "x').ok).toBe(false);
    expect(parseQuickCheck("a ".repeat(300)).ok).toBe(false);
  });

  it("recognises script wrappers", () => {
    for (const f of ["npm.cmd", "x.BAT", "a.ps1"])
      expect(isScriptWrapper(f)).toBe(true);
    for (const f of ["node.exe", "git", "code.exe"])
      expect(isScriptWrapper(f)).toBe(false);
  });
});
