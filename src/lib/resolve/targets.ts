import type { PrDetail } from "@/lib/pr/schema";
import type { PromptTarget } from "@/lib/resolve/prompt";
import { parseRef } from "@/lib/resolve/schema";

// From the refs I selected to what the prompt carries (specs/009-resolve-comments-flow/research.md R11): read
// from the PR as GitHub shows it now, never from the browser's copy. A target that is gone, already resolved
// or marked done is skipped with its reason and the rest goes on (spec edge case, FR-029). Pure.

export type SkipReason = "gone" | "resolved" | "done" | "bad_ref";

export const SKIP_TEXT: Record<SkipReason, string> = {
  gone: "This comment is no longer on the pull request.",
  resolved: "This thread was already resolved.",
  done: "This comment is already marked done.",
  bad_ref: "This is not a comment of this pull request.",
};

export type SelectedTargets = {
  targets: PromptTarget[];
  skipped: { ref: string; reason: SkipReason }[];
};

export function selectTargets(
  detail: Pick<PrDetail, "threads" | "timeline">,
  refs: readonly string[],
  done: ReadonlySet<string>,
  /** Self-review findings, already read for the refs of kind `finding` (feature 009, US5). */
  findings: ReadonlyMap<string, PromptTarget> = new Map(),
): SelectedTargets {
  const targets: PromptTarget[] = [];
  const skipped: SelectedTargets["skipped"] = [];
  for (const ref of refs) {
    const parsed = parseRef(ref);
    if (!parsed) {
      skipped.push({ ref, reason: "bad_ref" });
      continue;
    }
    if (parsed.kind === "finding") {
      const finding = findings.get(ref);
      if (finding) targets.push(finding);
      else skipped.push({ ref, reason: "gone" });
      continue;
    }
    if (parsed.kind === "thread") {
      const thread = detail.threads.find((t) => t.id === parsed.id);
      if (!thread) skipped.push({ ref, reason: "gone" });
      else if (thread.isResolved) skipped.push({ ref, reason: "resolved" });
      else
        targets.push({
          ref,
          kind: "thread",
          path: thread.path,
          line: thread.line ?? thread.originalLine,
          outdated: thread.isOutdated,
          comments: thread.comments.map((c) => ({
            author: c.author,
            body: c.body,
          })),
          diffHunk: thread.diffHunk,
        });
      continue;
    }
    const entry = detail.timeline.find(
      (e) => e.kind !== "commit" && e.id === parsed.id,
    );
    if (!entry || entry.kind === "commit" || entry.body.trim() === "")
      skipped.push({ ref, reason: "gone" });
    else if (done.has(parsed.id)) skipped.push({ ref, reason: "done" });
    else
      targets.push({
        ref,
        kind: "general",
        path: null,
        line: null,
        outdated: false,
        comments: [{ author: entry.author, body: entry.body }],
      });
  }
  return { targets, skipped };
}
