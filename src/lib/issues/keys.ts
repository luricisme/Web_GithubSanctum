import { parsePatch } from "@/lib/pr/patch";
import { MAX_FOUND_KEYS, type FoundKey } from "./schema";

// Where the issue keys of a PR are found (specs/011-linked-issues/research.md R1, spec FR-005 to FR-009).
// Pure. The server calls it with what GitHub says about the PR; keys are never an input of a run.
// Joined form per spec (nlx-1-2), not compared with the user's checkout-pr.mjs.

export type KeyInput = {
  files: { path: string; patch: string | null }[];
  branch: string;
  title: string;
  body: string;
};

// A project prefix, a dash and a number; an optional run of further numbers joined by dashes
// (`nlx-34288-34289` is keys 34288 and 34289 of one project).
const KEY_RUN =
  /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,19})((?:-\d{1,7})+)(?![A-Za-z0-9])/g;
const BROWSE_LINK = /\/browse\/([A-Za-z][A-Za-z0-9]{1,19}-\d{1,7})(?![\w-])/g;
const IGNORED_PREFIXES = new Set(["PR", "REVIEW"]);

function keysIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(KEY_RUN)) {
    const prefix = match[1].toUpperCase();
    if (IGNORED_PREFIXES.has(prefix)) continue;
    for (const number of match[2].split("-").filter(Boolean))
      found.push(`${prefix}-${Number(number)}`);
  }
  return found;
}

/** The last path segment that holds a key: the file name without extension, else the parent folders. */
function segmentKeys(path: string): string[] {
  const parts = path.split("/").filter(Boolean);
  const file = parts.pop() ?? "";
  const stem = file.includes(".") ? file.slice(0, file.lastIndexOf(".")) : file;
  for (const segment of [stem, ...parts.reverse()]) {
    const keys = keysIn(segment);
    if (keys.length > 0) return keys;
  }
  return [];
}

function addedLines(patch: string | null): string[] {
  if (!patch) return [];
  const lines: string[] = [];
  for (const hunk of parsePatch(patch))
    for (const line of hunk.lines)
      if (line.kind === "add") lines.push(line.text);
  return lines;
}

export function findKeys(input: KeyInput): {
  keys: FoundKey[];
  leftOut: number;
} {
  const byKey = new Map<string, FoundKey>();
  const add = (key: string, source: string, priority: 1 | 2 | 3) => {
    const known = byKey.get(key);
    if (!known) {
      byKey.set(key, { key, sources: [source], priority });
      return;
    }
    if (!known.sources.includes(source)) known.sources.push(source);
    if (priority < known.priority) known.priority = priority;
  };

  for (const file of input.files)
    for (const key of segmentKeys(file.path)) add(key, file.path, 1);
  for (const file of input.files)
    for (const line of addedLines(file.patch))
      for (const key of keysIn(line)) add(key, "diff", 2);
  for (const key of keysIn(input.branch)) add(key, "branch", 3);
  for (const key of keysIn(input.title)) add(key, "title", 3);
  for (const match of input.body.matchAll(BROWSE_LINK))
    for (const key of keysIn(match[1])) add(key, "body", 3);

  // Stable by priority; within a priority the order of discovery (Map keeps it).
  const ordered = [...byKey.values()].sort((a, b) => a.priority - b.priority);
  return {
    keys: ordered.slice(0, MAX_FOUND_KEYS),
    leftOut: Math.max(0, ordered.length - MAX_FOUND_KEYS),
  };
}
