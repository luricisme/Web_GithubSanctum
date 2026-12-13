import { MAX_PATTERN } from "@/lib/rules/limits";

// A file-scope pattern is a safe subset of a path glob (research.md R9). Matching a pattern to
// changed files belongs to feature 007; this module only validates, normalises and compares.

const CONTROL = /[\u0000-\u001f\u007f]/;
const FORBIDDEN = /[,`{}[\]!"]/;

export type PatternResult =
  { ok: true; pattern: string } | { ok: false; message: string };

export function normalisePattern(input: string): PatternResult {
  const pattern = input.trim().replaceAll("\\", "/");
  if (pattern === "")
    return { ok: false, message: "A file pattern cannot be empty." };
  if (pattern.length > MAX_PATTERN)
    return {
      ok: false,
      message: `A file pattern is at most ${MAX_PATTERN} characters.`,
    };
  if (CONTROL.test(pattern))
    return {
      ok: false,
      message: "A file pattern contains characters that are not allowed.",
    };
  if (pattern.startsWith("/") || /^[A-Za-z]:/.test(pattern))
    return { ok: false, message: "A file pattern must be relative." };
  if (pattern.split("/").includes(".."))
    return { ok: false, message: 'A file pattern cannot contain "..".' };
  if (FORBIDDEN.test(pattern))
    return {
      ok: false,
      message:
        'A file pattern cannot contain , ` { } [ ] ! or ". Use * ** or ? only.',
    };
  return { ok: true, pattern };
}

/** Either rule covers all files, or they share an identical pattern. */
export function overlaps(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  const set = new Set(a);
  return b.some((pattern) => set.has(pattern));
}
