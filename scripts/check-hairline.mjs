// Hairline-count check (constitution V, contracts/ci-checks.md). The figure and its engine are
// imported only by src/components/illustrations/HairlineFigure.tsx, and the wrapper is used only
// by the empty-state components below (inbox, rule sets), so a screen can never show more than one.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const SRC = "src";
const WRAPPER = "src/components/illustrations/HairlineFigure.tsx";
const WRAPPER_USERS = [
  "src/components/sections/inbox/InboxState.tsx",
  "src/components/sections/setup/rules/RuleSetList.tsx",
];
const ILLUSTRATIONS = "src/components/illustrations/";

const IMPORT = /(?:from\s*|import\s*\(\s*|import\s+)["'`]([^"'`]+)["'`]/g;

const usesWrapper = (specifier) => /(^|\/)HairlineFigure$/.test(specifier);
const isFigureOrEngine = (specifier) =>
  !usesWrapper(specifier) &&
  (/@lucasmarkes\/hairline/.test(specifier) ||
    /(^|\/)kernel(\.js)?$/.test(specifier) ||
    /(^|\/)illustrations\//.test(specifier));

/**
 * @param {string} text file contents
 * @param {string} file repo-relative path with forward slashes
 * @returns {{ file: string, line: number, message: string }[]}
 */
export function scanSource(text, file) {
  // Files inside the illustrations folder are the figure and engine themselves.
  if (file.startsWith(ILLUSTRATIONS) && file !== WRAPPER) return [];
  const failures = [];
  for (const m of text.matchAll(IMPORT)) {
    const line = text.slice(0, m.index).split("\n").length;
    if (isFigureOrEngine(m[1]) && file !== WRAPPER) {
      failures.push({
        file,
        line,
        message: `imports the Hairline figure or engine (${m[1]}); only HairlineFigure.tsx may`,
      });
    } else if (usesWrapper(m[1]) && !WRAPPER_USERS.includes(file)) {
      failures.push({
        file,
        line,
        message: `imports HairlineFigure; only ${WRAPPER_USERS.join(", ")} may`,
      });
    }
  }
  return failures;
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(tsx?|jsx?|mjs)$/.test(entry)) yield path;
  }
}

export function scanRepo(root = SRC) {
  const failures = [];
  for (const path of walk(root)) {
    const file = relative(".", path).split(sep).join("/");
    failures.push(...scanSource(readFileSync(path, "utf8"), file));
  }
  return failures;
}

function main() {
  const failures = scanRepo();
  if (failures.length > 0) {
    for (const f of failures)
      console.error(`${f.file}:${f.line}  ${f.message}`);
    console.error(`check:hairline: ${failures.length} failure(s)`);
    process.exit(1);
  }
  console.log(
    "check:hairline: the figure is reachable only through the wrapper",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
