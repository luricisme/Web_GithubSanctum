import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import {
  partitionReviewAnchors,
  type Anchors,
  type DroppedFinding,
  type PartitionOptions,
} from "@/lib/ai/anchor";
import { safeRelativePath } from "@/lib/ai/anchor-paths";
import type { RunEvent } from "@/lib/ai/classify";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import {
  parseRunOutput,
  sanitiseStrings,
  type FixAnswer,
  type FixEdit,
  type FixOutput,
  type FixProposal,
  type ReviewAnswer,
  type ReviewOutput,
} from "@/lib/ai/output-schema";
import { applyEdits, type ProposalFailure } from "@/lib/resolve/edits";
import type { RunKind, Worktree } from "@/lib/ai/types";
import { resolveInsideWorktree } from "@/server/ai/worktree";

// From the stream of events to a validated answer (specs/005-copilot-cli-spike/contracts/
// run-output-schema.md). Nothing leaves here that was not checked. A structurally bad answer is rejected
// whole; since feature 007 a review finding that cannot be placed on the diff is dropped on its own and
// listed (specs/007-ai-review-line-comments/research.md R4), while the rest is kept.

/** Confirmed by live proof L1: the event that carries the model's text, with its text in `data.content`. */
export const ANSWER_EVENT = "assistant.message";

/**
 * The model's answer: the last `assistant.message` event whose content is not empty. Earlier messages
 * of a run that used tools have empty content and a list of tool requests (live proof L1).
 */
export function extractAnswer(events: RunEvent[]): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (event.type !== ANSWER_EVENT) continue;
    const content = event.data?.content;
    if (typeof content === "string" && content.trim() !== "") return content;
  }
  return null;
}

export type AnswerContext = {
  worktree: Pick<Worktree, "path">;
  /** Needed for a review answer. */
  anchors?: Anchors;
  /** A since-last-review run: findings must end on a line changed since (research R6). */
  partition?: PartitionOptions;
  /** The files the run changed in the worktree, forward slashes (always empty for a healthy read-only run). */
  filesChanged: string[];
  /** The thread or finding ids the caller sent (a fix answer may only answer these). */
  refs?: string[];
};

const invalid = (detail: string) => err(fail("invalid_output", detail));

export async function validateAnswer(
  kind: "review",
  text: string,
  context: AnswerContext,
): Promise<Result<ReviewAnswer>>;
export async function validateAnswer(
  kind: "fix",
  text: string,
  context: AnswerContext,
): Promise<Result<FixAnswer>>;
export async function validateAnswer(
  kind: RunKind,
  text: string,
  context: AnswerContext,
): Promise<Result<ReviewAnswer | FixAnswer>>;
export async function validateAnswer(
  kind: RunKind,
  text: string,
  context: AnswerContext,
): Promise<Result<ReviewAnswer | FixAnswer>> {
  const parsed = parseRunOutput(kind, text);
  if (!parsed.ok) return parsed;

  if (kind === "review") {
    const output = parsed.value as ReviewOutput;
    if (!context.anchors)
      return err(fail("internal", "no anchors for a review answer"));
    const { kept, dropped } = partitionReviewAnchors(
      output,
      context.anchors,
      context.partition,
    );
    const placed: typeof kept = [];
    const all: DroppedFinding[] = [...dropped];
    for (const finding of kept) {
      // The path is a changed file of the PR already; a deleted file (LEFT) is not on disk.
      if (finding.side === "RIGHT") {
        const inside = await resolveInsideWorktree(
          context.worktree,
          finding.path,
        );
        if (!inside.ok) {
          all.push({
            path: finding.path,
            line: finding.line,
            side: finding.side,
            reason: "outside_worktree",
          });
          continue;
        }
      }
      placed.push(finding);
    }
    const answer: ReviewAnswer = {
      findings: placed,
      ...(output.summary !== undefined ? { summary: output.summary } : {}),
      dropped: all,
    };
    return ok(sanitiseStrings(answer));
  }

  return validateFix(parsed.value as FixOutput, context);
}

/** The text of a file in the worktree, or null when it is missing; a symlink out of the worktree is refused. */
async function readInside(
  worktree: Pick<Worktree, "path">,
  path: string,
): Promise<{ text: string } | { missing: true } | { refused: true }> {
  const inside = await resolveInsideWorktree(worktree, path);
  if (!inside.ok) {
    // Missing is fine for a create; anything else resolved outside is refused.
    const target = join(worktree.path, path);
    try {
      await lstat(target);
      return { refused: true };
    } catch {
      return { missing: true };
    }
  }
  try {
    return { text: await readFile(inside.value, "utf8") };
  } catch {
    return { refused: true };
  }
}

/** True when the nearest existing ancestor of a new file's folder is inside the worktree. */
async function parentInside(
  worktree: Pick<Worktree, "path">,
  path: string,
): Promise<boolean> {
  try {
    const root = await realpath(worktree.path);
    let dir = dirname(join(worktree.path, path));
    for (;;) {
      try {
        const real = await realpath(dir);
        return real === root || real.startsWith(root + sep);
      } catch {
        const up = dirname(dir);
        if (up === dir) return false;
        dir = up;
      }
    }
  } catch {
    return false;
  }
}

async function validateFix(
  output: FixOutput,
  context: AnswerContext,
): Promise<Result<FixAnswer>> {
  const sent = new Set(context.refs ?? output.proposals.map((p) => p.ref));
  const seen = new Set<string>();
  const proposals: FixProposal[] = [];
  const failed: FixAnswer["failed"] = [];
  for (const [index, proposal] of output.proposals.entries()) {
    if (!sent.has(proposal.ref))
      return invalid(
        `proposals.${index}.ref: not one of the ids that were sent`,
      );
    if (seen.has(proposal.ref))
      return invalid(`proposals.${index}.ref: answered more than once`);
    seen.add(proposal.ref);
    const base = {
      ref: proposal.ref,
      explanation: proposal.explanation,
      reply: proposal.reply,
    };
    if (proposal.noChangeNeeded) {
      proposals.push({ ...base, noChange: true, changes: [] });
      continue;
    }
    const result = await changesFor(proposal.edits, context.worktree);
    if (result.ok)
      proposals.push({ ...base, noChange: false, changes: result.changes });
    else failed.push({ ref: proposal.ref, reason: result.reason });
  }
  for (const ref of sent)
    if (!seen.has(ref)) failed.push({ ref, reason: "no_answer" });
  return ok(sanitiseStrings({ proposals, failed }));
}

async function changesFor(
  edits: FixEdit[],
  worktree: Pick<Worktree, "path">,
): Promise<
  | { ok: true; changes: FixProposal["changes"] }
  | { ok: false; reason: ProposalFailure }
> {
  const byPath = new Map<string, FixEdit[]>();
  for (const edit of edits) {
    const safe = safeRelativePath(edit.path);
    if (safe === null) return { ok: false, reason: "unsafe_path" };
    byPath.set(safe, [...(byPath.get(safe) ?? []), edit]);
  }
  const changes: FixProposal["changes"] = [];
  for (const [path, list] of byPath) {
    const creates = list.filter(
      (e): e is { path: string; create: string } => "create" in e,
    );
    if (creates.length > 0) {
      if (list.length > 1) return { ok: false, reason: "edit_overlap" };
      const existing = await readInside(worktree, path);
      if (!("missing" in existing)) return { ok: false, reason: "file_exists" };
      if (!(await parentInside(worktree, path)))
        return { ok: false, reason: "unsafe_path" };
      changes.push({ path, after: creates[0].create, created: true });
      continue;
    }
    const existing = await readInside(worktree, path);
    if ("refused" in existing) return { ok: false, reason: "unsafe_path" };
    if ("missing" in existing) return { ok: false, reason: "find_not_found" };
    const applied = applyEdits(
      existing.text,
      list.filter(
        (e): e is { path: string; find: string; replace: string } =>
          "find" in e,
      ),
    );
    if (!applied.ok) return { ok: false, reason: applied.reason };
    changes.push({ path, after: applied.text, created: false });
  }
  return { ok: true, changes };
}
