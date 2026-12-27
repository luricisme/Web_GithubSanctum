import { z } from "zod";
import { fail, err, ok, type Result } from "@/lib/ai/failures";
import { stripControl } from "@/lib/pr/text";
import type { RunKind } from "@/lib/ai/types";

// What a Copilot run must return and what validation accepts (specs/005-copilot-cli-spike/contracts/
// run-output-schema.md). Copilot CLI has no schema flag, so the model is asked for one JSON object and
// the answer is checked here, whole or not at all. Pure.

export const MAX_ANSWER_CHARS = 4 * 1024 * 1024;
const MAX_DEPTH = 20;
const MAX_FINDINGS = 500;
const MAX_PROPOSALS = 20;

export const SEVERITIES = ["blocker", "major", "minor", "nit"] as const;

const findingSchema = z
  .object({
    path: z.string().min(1).max(500),
    line: z.number().int().positive(),
    startLine: z.number().int().positive().optional(),
    side: z.enum(["LEFT", "RIGHT"]),
    severity: z.enum(SEVERITIES),
    rule: z.string().max(200).nullable(),
    explanation: z.string().min(1).max(2000),
    comment: z.string().min(1).max(4000),
    suggestion: z.string().max(4000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.startLine !== undefined && value.startLine > value.line)
      ctx.addIssue({
        code: "custom",
        path: ["startLine"],
        message: "startLine_after_line",
      });
    if (value.suggestion !== undefined && value.side === "LEFT")
      ctx.addIssue({
        code: "custom",
        path: ["suggestion"],
        message: "suggestion_on_left",
      });
  });

export const reviewOutputSchema = z
  .object({
    findings: z.array(findingSchema).max(MAX_FINDINGS),
    summary: z.string().max(2000).optional(),
  })
  .strict();

const proposalBase = {
  ref: z.string().min(1).max(200),
  explanation: z.string().min(1).max(2000),
  reply: z.string().min(1).max(2000),
};

// Feature 009: a proposal is exact-text edits, never a model-written diff (contracts/fix-answer.md).
const editSchema = z.union([
  z
    .object({
      path: z.string().min(1).max(500),
      find: z.string().min(1).max(20_000),
      replace: z.string().max(100_000),
    })
    .strict(),
  z
    .object({
      path: z.string().min(1).max(500),
      create: z.string().max(100_000),
    })
    .strict(),
]);
export type FixEdit = z.infer<typeof editSchema>;

export const fixOutputSchema = z
  .object({
    proposals: z
      .array(
        z.discriminatedUnion("noChangeNeeded", [
          z
            .object({
              ...proposalBase,
              noChangeNeeded: z.literal(false),
              edits: z.array(editSchema).min(1).max(30),
            })
            .strict(),
          z
            .object({
              ...proposalBase,
              noChangeNeeded: z.literal(true),
            })
            .strict(),
        ]),
      )
      .max(MAX_PROPOSALS),
  })
  .strict();

export type ReviewOutput = z.infer<typeof reviewOutputSchema>;
export type FixOutput = z.infer<typeof fixOutputSchema>;
export type Finding = ReviewOutput["findings"][number];

/**
 * What a validated review answer is (feature 007, research R4): the findings that can be placed on the
 * PR's diff, and the ones that were dropped one by one. A structurally bad answer never gets here.
 */
export type ReviewAnswer = {
  findings: Finding[];
  summary?: string;
  dropped: import("@/lib/ai/anchor").DroppedFinding[];
};

/**
 * What a validated fix answer is (feature 009, contracts/fix-answer.md): the proposals whose edits can be made
 * on the PR's files, with the resulting text of every file, and the refs that failed one by one.
 */
export type FixProposal = {
  ref: string;
  explanation: string;
  reply: string;
  noChange: boolean;
  /** Empty for a no-change proposal. `after` is the full new text; `created` is true for a new file. */
  changes: { path: string; after: string; created: boolean }[];
};
export type FixAnswer = {
  proposals: FixProposal[];
  failed: {
    ref: string;
    reason: import("@/lib/resolve/edits").ProposalFailure;
  }[];
};

const invalid = (detail: string) => err(fail("invalid_output", detail));

/** The JSON inside one optional Markdown code fence; text with anything else around it is left as it is. */
export function stripFence(text: string): string {
  const trimmed = text.trim();
  const match = /^```[A-Za-z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/.exec(trimmed);
  return match ? match[1] : trimmed;
}

function depthOf(value: unknown, level = 1): number {
  if (typeof value !== "object" || value === null) return level;
  let deepest = level;
  for (const child of Object.values(value)) {
    deepest = Math.max(deepest, depthOf(child, level + 1));
    if (deepest > MAX_DEPTH) return deepest;
  }
  return deepest;
}

/** Control characters other than newline and tab are removed from every string. */
export function sanitiseStrings<T>(value: T): T {
  if (typeof value === "string") return stripControl(value) as T;
  if (Array.isArray(value))
    return value.map((item) => sanitiseStrings(item)) as T;
  if (typeof value === "object" && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, sanitiseStrings(v)]),
    ) as T;
  return value;
}

export function parseRunOutput(
  kind: "review",
  text: string,
): Result<ReviewOutput>;
export function parseRunOutput(kind: "fix", text: string): Result<FixOutput>;
export function parseRunOutput(
  kind: RunKind,
  text: string,
): Result<ReviewOutput | FixOutput>;
/**
 * One JSON object, nothing else, valid for the run kind. A rejection names the rule and the path of
 * the field (for example `findings.2.severity: invalid_value`), never the content.
 */
export function parseRunOutput(
  kind: RunKind,
  text: string,
): Result<ReviewOutput | FixOutput> {
  if (text.length > MAX_ANSWER_CHARS) return invalid("answer: too large");
  const source = stripFence(text);
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return invalid("answer: not one valid JSON value");
  }
  if (depthOf(value) > MAX_DEPTH) return invalid("answer: nested too deeply");
  const parsed = (
    kind === "review" ? reviewOutputSchema : fixOutputSchema
  ).safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue.path.join(".") || "answer";
    const rule = issue.code === "custom" ? issue.message : issue.code;
    return invalid(`${where}: ${rule}`);
  }
  return ok(parsed.data);
}
