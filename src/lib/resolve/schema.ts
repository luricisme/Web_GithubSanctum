import { z } from "zod";
import { MAX_INSTRUCTION } from "@/lib/review/limits";
import type { ProposalFailure } from "@/lib/resolve/edits";
import type { ProposalState } from "@/lib/resolve/state";

// Shapes of the resolve flow shared by the browser, the server and tests (specs/009-resolve-comments-flow/
// contracts/actions-and-status.md). The inputs live here because a "use server" file may export async
// functions only. Pure.

export const MAX_TARGETS = 20;
export const MAX_COMMIT_MESSAGE = 2000;
export const MAX_DIFF_CHARS = 200_000;
export const POLL_MS = 1500;

export type TargetKind = "thread" | "general" | "finding";

const REF = /^(thread|comment|finding):([A-Za-z0-9_=+/-]{1,200})$/;
export const refSchema = z.string().regex(REF);

const KIND_OF_PREFIX = {
  thread: "thread",
  comment: "general",
  finding: "finding",
} as const;
const PREFIX_OF_KIND = {
  thread: "thread",
  general: "comment",
  finding: "finding",
} as const;

export const makeRef = (kind: TargetKind, id: string | number) =>
  `${PREFIX_OF_KIND[kind]}:${id}`;

export function parseRef(ref: string): { kind: TargetKind; id: string } | null {
  const match = REF.exec(ref);
  if (!match) return null;
  return {
    kind: KIND_OF_PREFIX[match[1] as keyof typeof KIND_OF_PREFIX],
    id: match[2],
  };
}

export const RUN_STAGES = [
  "worktree",
  "clone",
  "asking",
  "preparing",
  "finishing",
] as const;
export type ResolveStage = (typeof RUN_STAGES)[number];
export const STAGE_LABELS: Record<ResolveStage, string> = {
  worktree: "Preparing the worktree",
  clone: "Cloning the repository",
  asking: "Asking Copilot",
  preparing: "Preparing the changes",
  finishing: "Finishing",
};

const pr = {
  owner: z.string().min(1).max(100),
  repo: z.string().min(1).max(100),
  number: z.number().int().positive(),
};
export const prInput = z.strictObject(pr);
export type PrInput = z.infer<typeof prInput>;

const id = z.number().int().positive();

export const startResolveRunInput = z.strictObject({
  ...pr,
  targets: z
    .array(refSchema)
    .min(1)
    .max(MAX_TARGETS)
    .refine((list) => new Set(list).size === list.length, "duplicate targets"),
  model: z.string().min(1).max(100),
  ruleSetIds: z.array(id).max(200),
  instruction: z.string().max(MAX_INSTRUCTION).optional(),
});
export const cancelResolveRunInput = z.strictObject({ runId: id });
export const regenerateProposalInput = z.strictObject({
  proposalId: id,
  model: z.string().min(1).max(100),
  instruction: z.string().max(MAX_INSTRUCTION).optional(),
});
export const setProposalStateInput = z.strictObject({
  proposalId: id,
  to: z.enum(["proposed", "approved", "rejected"]),
});
export const editProposalDiffInput = z.strictObject({
  proposalId: id,
  diff: z.string().min(1).max(MAX_DIFF_CHARS),
});
export const commitAndPushInput = z.strictObject({
  ...pr,
  message: z.string().trim().min(1).max(MAX_COMMIT_MESSAGE),
  /** From the preview that was confirmed. */
  fingerprint: z.string().regex(/^[0-9a-f]{40,64}$/),
});
export const saveReplyDraftInput = z.strictObject({
  replyId: id,
  body: z.string().max(60_000).optional(),
  alsoResolve: z.boolean().optional(),
  skip: z.boolean().optional(),
});
export const sendRepliesInput = z.strictObject({
  ...pr,
  replyIds: z.array(id).min(1).max(100),
});
export const discardWorktreeInput = z.strictObject({
  ...pr,
  confirmLoss: z.boolean(),
});

/** What a proposal looks like to the page. */
export type ProposalView = {
  id: number;
  ref: string;
  targetKind: TargetKind;
  path: string | null;
  line: number | null;
  state: ProposalState;
  noChange: boolean;
  explanation: string;
  reply: string;
  diff: string;
  diffEdited: boolean;
  applyError: string | null;
  regenOf: number | null;
  runId: number;
  headOid: string;
};

export type ResolveFailureView = {
  reason: string;
  message: string;
  next: string;
};

/** The status of one resolve run (polled by the run panel). */
export type ResolveRunStatus = {
  id: number;
  status: "running" | "done" | "failed" | "cancelled";
  stage: ResolveStage;
  keptCount: number;
  failedCount: number;
  failed: { ref: string; reason: ProposalFailure | string; message: string }[];
  failure: ResolveFailureView | null;
  noRules: boolean;
};
