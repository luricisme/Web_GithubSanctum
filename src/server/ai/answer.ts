import {
  partitionReviewAnchors,
  pathsInDiff,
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
  type FixOutput,
  type ReviewAnswer,
  type ReviewOutput,
} from "@/lib/ai/output-schema";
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
  /** The files the run changed in the worktree, forward slashes (a fix answer's diff must match them). */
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
): Promise<Result<FixOutput>>;
export async function validateAnswer(
  kind: RunKind,
  text: string,
  context: AnswerContext,
): Promise<Result<ReviewAnswer | FixOutput>>;
export async function validateAnswer(
  kind: RunKind,
  text: string,
  context: AnswerContext,
): Promise<Result<ReviewAnswer | FixOutput>> {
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

  const output = parsed.value as FixOutput;
  const changed = new Set(
    context.filesChanged
      .map((f) => safeRelativePath(f))
      .filter((f): f is string => f !== null),
  );
  for (const [index, proposal] of output.proposals.entries()) {
    if (context.refs && !context.refs.includes(proposal.ref))
      return invalid(
        `proposals.${index}.ref: not one of the ids that were sent`,
      );
    if (!proposal.noChangeNeeded) {
      const named = pathsInDiff(proposal.diff);
      if (named.length === 0)
        return invalid(`proposals.${index}.diff: names no file`);
      for (const path of named)
        if (!changed.has(path))
          return invalid(
            `proposals.${index}.diff: names a file the run did not change`,
          );
    }
  }
  return ok(sanitiseStrings(output));
}
