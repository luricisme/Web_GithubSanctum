import { parsePatch } from "@/lib/pr/patch";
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

/** One file as GitHub lists it (`pulls/{n}/files`): `patch` is null for a binary or too-large file. */
export type AnchorFile = {
  path: string;
  previousPath: string | null;
  changeType: "added" | "modified" | "deleted" | "renamed";
  patch: string | null;
};

/**
 * The anchors of the files GitHub returned for a pull request, so the same `isAnchored` check that
 * the review run uses can validate a comment against the diff GitHub itself shows (research R5).
 * A file with no patch has no anchors; its path is still known, so the reason is "not anchorable",
 * never "not in the PR".
 */
export function anchorsFromFiles(files: readonly AnchorFile[]): Anchors {
  const anchors: Anchors = {
    newPaths: new Set(),
    oldPaths: new Set(),
    right: new Map(),
    left: new Map(),
  };
  let hunkId = 0;
  for (const file of files) {
    const newPath =
      file.changeType === "deleted" ? null : safeRelativePath(file.path);
    const oldPath =
      file.changeType === "added"
        ? null
        : safeRelativePath(file.previousPath ?? file.path);
    if (newPath) anchors.newPaths.add(newPath);
    if (oldPath) anchors.oldPaths.add(oldPath);
    if (file.patch === null) continue;
    for (const hunk of parsePatch(file.patch)) {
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

export type DropReason =
  | "path_unsafe"
  | "path_not_in_pr"
  | "line_not_in_diff"
  | "since_range"
  | "outside_worktree";

/** A finding that was left out, described without any of the model's text. */
export type DroppedFinding = {
  path: string;
  line: number;
  side: "LEFT" | "RIGHT";
  reason: DropReason;
};

export type PartitionOptions = {
  /**
   * For "only changes since my last review" (research R6): the `path\0line` keys of the RIGHT lines that
   * were added or changed since that review. A finding must end on one of them, on the RIGHT side.
   */
  sinceRight?: ReadonlySet<string>;
};

export const sinceKey = (path: string, line: number) => key(path, line);

/**
 * Splits the findings of a review answer into the ones that can be placed on the PR's diff and the ones
 * that cannot (specs/007-ai-review-line-comments/research.md R4): an unsafe path, a path the PR did not
 * touch, a line not in the diff, or, in a since-last-review run, a line not changed since. The first
 * failing check names the reason. A kept finding has its path normalised. Nothing the model wrote
 * appears in a dropped entry except its line, its side and a path that passed `safeRelativePath`.
 */
export function partitionReviewAnchors(
  output: ReviewOutput,
  anchors: Anchors,
  options: PartitionOptions = {},
): { kept: ReviewOutput["findings"]; dropped: DroppedFinding[] } {
  const kept: ReviewOutput["findings"] = [];
  const dropped: DroppedFinding[] = [];
  for (const finding of output.findings) {
    const path = safeRelativePath(finding.path);
    const drop = (reason: DropReason) =>
      dropped.push({
        path: path ?? "(unsafe path)",
        line: finding.line,
        side: finding.side,
        reason,
      });
    if (path === null) {
      drop("path_unsafe");
      continue;
    }
    const touched =
      finding.side === "RIGHT" ? anchors.newPaths : anchors.oldPaths;
    if (!touched.has(path)) {
      drop("path_not_in_pr");
      continue;
    }
    if (!isAnchored(anchors, { ...finding, path })) {
      drop("line_not_in_diff");
      continue;
    }
    if (
      options.sinceRight &&
      (finding.side !== "RIGHT" ||
        !options.sinceRight.has(sinceKey(path, finding.line)))
    ) {
      drop("since_range");
      continue;
    }
    kept.push({ ...finding, path });
  }
  return { kept, dropped };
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
