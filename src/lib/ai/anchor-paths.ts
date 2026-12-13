import { isAbsolute, relative, resolve, sep } from "node:path";

// Paths that come from an AI answer or a caller are untrusted (specs/005-copilot-cli-spike/
// contracts/run-output-schema.md). Pure checks; the symlink check that needs the file system is
// `resolveInsideWorktree` in src/server/ai/worktree.ts.

const DRIVE = /^[A-Za-z]:/;

/**
 * A repo-relative path with forward slashes, or null when it is absolute, has a drive letter or UNC
 * form, a `..` segment, a NUL, or is empty.
 */
export function safeRelativePath(candidate: string): string | null {
  if (typeof candidate !== "string" || candidate === "") return null;
  if (candidate.includes("\0")) return null;
  if (DRIVE.test(candidate)) return null;
  if (/^[\\/]/.test(candidate)) return null;
  const segments = candidate
    .split(/[\\/]+/)
    .filter((s) => s !== "" && s !== ".");
  if (segments.length === 0 || segments.includes("..")) return null;
  return segments.join("/");
}

/** True when `candidate` stays inside `worktreePath` once resolved (no file system access). */
export function isInsideWorktree(
  worktreePath: string,
  candidate: string,
): boolean {
  const safe = safeRelativePath(candidate);
  if (safe === null) return false;
  const root = resolve(worktreePath);
  const target = resolve(root, safe);
  const rel = relative(root, target);
  return (
    rel !== "" &&
    !rel.startsWith("..") &&
    !isAbsolute(rel) &&
    !rel.startsWith(`..${sep}`)
  );
}
