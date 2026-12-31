import { getRuntimeConfig } from "@/lib/env";
import type { PrTarget } from "@/lib/ai/types";
import type { PrRef } from "@/lib/pr/address";
import type { QuickCheckView } from "@/lib/resolve/actions";
import type { WorktreeState } from "@/lib/resolve/state";
import type { ApplyResult, Combined, DiffCheck } from "./apply";
import { cannedOps } from "./ops-canned";
import type { CommitFailure, CommitOutcome, CommitPreview } from "./commit";
import type { QuickCheckOutcome } from "./quick-check";
import { realOps } from "./ops-real";
import type { Db, ProposalRow } from "./store";
import type { OpenResult } from "./vscode";

// Everything the apply step, the commit, the quick check and the editor do to the PR's worktree, behind one
// interface so the fixture stack (end-to-end tests, Lighthouse, the Hallmark gate) can answer without a git
// repository, as the review run does with its canned deps. A real install never sets SANCTUM_FIXTURE_TOOLS.

export type OpsCtx = {
  db: Db;
  nodeId: string;
  ref: PrRef;
  target: PrTarget;
  reposFolder: string | null;
};

export type NoWorktree = { ok: false; code: "no_worktree" };

export type ResolveOps = {
  worktreeState(c: OpsCtx): Promise<WorktreeState>;
  applyApproved(
    c: OpsCtx,
  ): Promise<
    { ok: true; results: ApplyResult[]; combined: Combined } | NoWorktree
  >;
  backToProposals(
    c: OpsCtx,
  ): Promise<
    { ok: true; results: ApplyResult[]; combined: Combined } | NoWorktree
  >;
  combined(c: OpsCtx): Promise<Combined | null>;
  editDiff(
    c: OpsCtx,
    proposal: ProposalRow,
    diff: string,
  ): Promise<
    DiffCheck | { ok: false; error: string; code: "applied" | "no_worktree" }
  >;
  prepareCommit(c: OpsCtx): Promise<
    | { ok: true; preview: CommitPreview }
    | {
        ok: false;
        failure: CommitFailure | { code: "no_worktree"; message: string };
      }
  >;
  commitAndPush(
    c: OpsCtx,
    message: string,
    fingerprint: string,
  ): Promise<
    | CommitOutcome
    | { ok: false; failure: { code: "no_worktree"; message: string } }
  >;
  quickCheck(
    c: OpsCtx,
  ): Promise<
    QuickCheckOutcome | { ok: false; reason: "no_worktree"; message: string }
  >;
  quickCheckView(c: OpsCtx, configured: boolean): Promise<QuickCheckView>;
  openInVsCode(
    c: OpsCtx,
  ): Promise<
    | OpenResult
    | { ok: false; path: string; reason: "prepare_failed"; message: string }
  >;
  discard(
    c: OpsCtx,
    confirmLoss: boolean,
  ): Promise<
    | { ok: true }
    | {
        ok: false;
        code: "has_changes" | "no_worktree" | "failed";
        message: string;
      }
  >;
  refresh(
    c: OpsCtx,
  ): Promise<
    | { ok: true }
    | { ok: false; code: "worktree_changed" | "failed"; message: string }
  >;
  pullReminder(c: OpsCtx, branch: string): Promise<boolean>;
};

export function getOps(): ResolveOps {
  return getRuntimeConfig().fixtureToolsPath ? cannedOps : realOps;
}
