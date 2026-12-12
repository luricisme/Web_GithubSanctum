import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

// Spec SC-005: this feature runs no git command and no AI. Its code may not spawn a process, so a
// future change cannot add one without failing here and going through its own spec.
const FOLDERS = [
  "src/server/pr",
  "src/app/pr",
  "src/components/sections/pr",
  "src/lib/pr",
];

const FORBIDDEN = [
  { name: "the tool runner", pattern: /@\/server\/exec/ },
  { name: "node:child_process", pattern: /(?:node:)?child_process/ },
  { name: "a git or copilot command", pattern: /["'`](?:git|copilot|gh)["'`]/ },
];

function* sourceFiles(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (/\.(ts|tsx|mjs)$/.test(entry)) yield path;
  }
}

it("starts no process in the PR detail code", () => {
  const problems: string[] = [];
  for (const folder of FOLDERS) {
    for (const file of sourceFiles(folder)) {
      const text = readFileSync(file, "utf8");
      for (const { name, pattern } of FORBIDDEN) {
        if (pattern.test(text)) problems.push(`${file}: mentions ${name}`);
      }
    }
  }
  expect(problems).toEqual([]);
});
