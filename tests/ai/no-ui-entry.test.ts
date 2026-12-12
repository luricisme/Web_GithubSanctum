import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// FR-032: the spike adds no page, route, server action or button that starts an AI run or performs
// a git or GitHub write. Making it a failing test means 006 to 008 must add the first entry point on
// purpose.

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

const UI_FILES = [...walk("src/app"), ...walk("src/components")];
const OPERATIONS = [
  "startRun",
  "ensureWorktree",
  "pushHead",
  "discardWorktree",
];

describe("no UI entry to the Copilot integration (FR-032)", () => {
  it("finds the UI files to check", () => {
    expect(UI_FILES.length).toBeGreaterThan(20);
  });

  it("nothing under src/app or src/components imports src/server/ai", () => {
    const offenders = UI_FILES.filter((file) =>
      /from\s+["']@\/server\/ai\b|import\(["']@\/server\/ai\b/.test(
        readFileSync(file, "utf8"),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it("no client file imports a lib/ai module that needs child processes", () => {
    const aiLib = walk("src/lib/ai");
    const spawning = aiLib.filter((file) =>
      /node:child_process|node:fs/.test(readFileSync(file, "utf8")),
    );
    expect(spawning).toEqual([]);
  });

  it("no route, page or server action mentions an operation that runs or writes", () => {
    const offenders = UI_FILES.filter((file) => {
      const text = readFileSync(file, "utf8");
      return OPERATIONS.some((name) => new RegExp(`\\b${name}\\b`).test(text));
    });
    expect(offenders).toEqual([]);
  });
});
