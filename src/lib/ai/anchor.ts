import { parsePatch } from "@/lib/pr/patch";
import { fail, type AiFailure } from "@/lib/ai/failures";
import { safeRelativePath } from "@/lib/ai/anchor-paths";
import type { ReviewOutput } from "@/lib/ai/output-schema";

// Where a review comment may be placed: the (path, side, line) triples of a pull request's diff, the
// way GitHub accepts them (specs/005-copilot-cli-spike/contracts/run-output-schema.md, "Anchoring
// check"). The same check is what 007 runs again just before it submits a review (constitution XIV).
// Pure: the diff text is read by src/server/ai/diff.ts.

export type Anchors = {
  /** Paths the PR touches on the new side (added, modified, renamed to) and on the old side. */
  newPaths: Set<string>;
  oldPaths: Set<string>;
  /** `path\0line` -> id of the hunk it is in. RIGHT is the new file, LEFT the old one. */
  right: Map<string, number>;
  left: Map<string, number>;
};

const key = (path: string, line: number) => `${path}\0${line}`;

function cleanName(raw: string): string | null {
  let name = raw.replace(/\t.*$/, "").trim(); // git appends a tab after a name with a space
  if (name === "/dev/null") return null;
  if (name.startsWith('"')) return null; // a quoted (escaped) name cannot be anchored
  name = name.replace(/^[ab]\//, "");
  return name === "" ? null : name;
}

/**
 * The anchors of a unified diff made with `git diff` (default context of three lines, which is what
 * GitHub shows). A name that git had to quote is skipped, so nothing can be anchored in that file.
 */
export function parseDiffAnchors(diff: string): Anchors {
  const anchors: Anchors = {
    newPaths: new Set(),
    oldPaths: new Set(),
    right: new Map(),
    left: new Map(),
  };
  const files = diff.split(/^diff --git /m).slice(1);
  let hunkId = 0;
  for (const file of files) {
    const lines = file.split("\n");
    let oldName: string | null = null;
    let newName: string | null = null;
    let renameFrom: string | null = null;
    let renameTo: string | null = null;
    let firstHunk = -1;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.startsWith("@@")) {
        firstHunk = i;
        break;
      }
      if (line.startsWith("--- ")) oldName = cleanName(line.slice(4));
      else if (line.startsWith("+++ ")) newName = cleanName(line.slice(4));
      else if (line.startsWith("rename from "))
        renameFrom = cleanName(line.slice(12));
      else if (line.startsWith("rename to "))
        renameTo = cleanName(line.slice(10));
    }
    const oldPath = oldName ?? renameFrom;
    const newPath = newName ?? renameTo;
    if (oldPath) anchors.oldPaths.add(oldPath);
    if (newPath) anchors.newPaths.add(newPath);
    if (firstHunk < 0) continue; // a pure rename, a mode change or a binary file has no lines
    for (const hunk of parsePatch(lines.slice(firstHunk).join("\n"))) {
      hunkId += 1;
      for (const line of hunk.lines) {
        if (line.kind === "add" && newPath && line.newLine !== null)
          anchors.right.set(key(newPath, line.newLine), hunkId);
        else if (line.kind === "remove" && oldPath && line.oldLine !== null)
          anchors.left.set(key(oldPath, line.oldLine), hunkId);
        else if (line.kind === "context") {
          if (newPath && line.newLine !== null)
            anchors.right.set(key(newPath, line.newLine), hunkId);
          if (oldPath && line.oldLine !== null)
            anchors.left.set(key(oldPath, line.oldLine), hunkId);
        }
      }
    }
  }
  return anchors;
}

export type Placement = {
  path: string;
  line: number;
  startLine?: number;
  side: "LEFT" | "RIGHT";
};

/** Every line of the comment (a range included) is in the diff, all in one hunk. */
export function isAnchored(anchors: Anchors, placement: Placement): boolean {
  const path = safeRelativePath(placement.path);
  if (path === null) return false;
  const map = placement.side === "RIGHT" ? anchors.right : anchors.left;
  const first = placement.startLine ?? placement.line;
  if (first > placement.line) return false;
  const hunk = map.get(key(path, placement.line));
  if (hunk === undefined) return false;
  for (let line = first; line < placement.line; line += 1)
    if (map.get(key(path, line)) !== hunk) return false;
  return true;
}

const invalid = (detail: string): AiFailure => fail("invalid_output", detail);

/**
 * The first reason a review answer cannot be posted: a path that is unsafe or not touched by the PR,
 * or a line that is not in the diff. Returns null when every finding is anchored. Details name the
 * finding and the rule, never the model's text.
 */
export function checkReviewAnchors(
  output: ReviewOutput,
  anchors: Anchors,
): AiFailure | null {
  for (const [index, finding] of output.findings.entries()) {
    const path = safeRelativePath(finding.path);
    if (path === null)
      return invalid(`findings.${index}.path: not a safe relative path`);
    const touched =
      finding.side === "RIGHT" ? anchors.newPaths : anchors.oldPaths;
    if (!touched.has(path))
      return invalid(
        `findings.${index}.path: not a file the pull request changed`,
      );
    if (!isAnchored(anchors, { ...finding, path }))
      return invalid(
        `anchor: findings.${index} (${finding.side} line ${finding.line}) is not in the diff`,
      );
  }
  return null;
}

/** The files named by a unified diff (`+++ b/x` and `--- a/x`), normalised, `/dev/null` left out. */
export function pathsInDiff(diff: string): string[] {
  const found = new Set<string>();
  for (const line of diff.split(/\r?\n/)) {
    if (!line.startsWith("--- ") && !line.startsWith("+++ ")) continue;
    const name = cleanName(line.slice(4));
    const safe = name === null ? null : safeRelativePath(name);
    if (safe) found.add(safe);
  }
  return [...found];
}
