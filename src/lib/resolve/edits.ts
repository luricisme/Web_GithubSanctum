// Exact-text edits of a proposal (specs/009-resolve-comments-flow/contracts/fix-answer.md). Pure.
// The model names text to find and text to put in its place; the app, not the model, makes the change and the
// diff, so a wrong line count can never produce a broken patch.

export type TextEdit = { find: string; replace: string };

export type EditFailure = "find_not_found" | "find_ambiguous" | "edit_overlap";

export type EditResult =
  { ok: true; text: string } | { ok: false; reason: EditFailure };

const toLf = (text: string) => text.replace(/\r\n/g, "\n");

/**
 * Applies every edit to `text`. Each `find` must occur exactly once (compared with CRLF read as LF) and the
 * matched ranges must not overlap. The file's own line ending is kept for the result.
 */
export function applyEdits(text: string, edits: TextEdit[]): EditResult {
  const crlf = text.includes("\r\n");
  const source = toLf(text);
  const spans: { start: number; end: number; replace: string }[] = [];
  for (const edit of edits) {
    const find = toLf(edit.find);
    if (find === "") return { ok: false, reason: "find_not_found" };
    const first = source.indexOf(find);
    if (first < 0) return { ok: false, reason: "find_not_found" };
    if (source.indexOf(find, first + 1) >= 0)
      return { ok: false, reason: "find_ambiguous" };
    spans.push({
      start: first,
      end: first + find.length,
      replace: toLf(edit.replace),
    });
  }
  spans.sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i += 1)
    if (spans[i].start < spans[i - 1].end)
      return { ok: false, reason: "edit_overlap" };
  let out = "";
  let at = 0;
  for (const span of spans) {
    out += source.slice(at, span.start) + span.replace;
    at = span.end;
  }
  out += source.slice(at);
  return { ok: true, text: crlf ? out.replace(/\n/g, "\r\n") : out };
}

/** Per-proposal reasons that are not run failures; shown on the proposal itself. */
export const PROPOSAL_FAILURES = [
  "find_not_found",
  "find_ambiguous",
  "file_exists",
  "edit_overlap",
  "no_answer",
  "unsafe_path",
  "patch_failed",
] as const;
export type ProposalFailure = (typeof PROPOSAL_FAILURES)[number];

export const PROPOSAL_FAILURE_TEXT: Record<ProposalFailure, string> = {
  find_not_found: "The text the AI wanted to change was not found in the file.",
  find_ambiguous:
    "The text the AI wanted to change appears more than once in the file.",
  file_exists: "The AI wanted to create a file that already exists.",
  edit_overlap: "Two of the AI's changes touch the same text.",
  no_answer: "The AI gave no answer for this comment.",
  unsafe_path: "The AI named a file path that is not allowed.",
  patch_failed: "The change does not apply to the current files.",
};
