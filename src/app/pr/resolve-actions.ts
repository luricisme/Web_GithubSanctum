"use server";

import { eq } from "drizzle-orm";
import { checkPushTarget } from "@/lib/ai/push-guard";
import { modelFor } from "@/lib/models/settings";
import { effectiveRules } from "@/lib/rules/effective";
import {
  failure,
  type CombinedFileView,
  type CommitPreviewView,
  type PushView,
  type ReplyView,
  type ResolveActionCode,
  type ResolveActionResult,
  type ResolvePanelData,
  type ResolvePanelState,
} from "@/lib/resolve/actions";
import {
  cancelResolveRunInput,
  commitAndPushInput,
  discardWorktreeInput,
  editProposalDiffInput,
  prInput,
  regenerateProposalInput,
  saveReplyDraftInput,
  sendRepliesInput,
  setProposalStateInput,
  startResolveRunInput,
  type PrInput,
  type ProposalView,
  type ResolveRunStatus,
} from "@/lib/resolve/schema";
import { canUserSet } from "@/lib/resolve/state";
import { now } from "@/server/clock";
import { WorktreeBusyError } from "@/server/busy";
import { getDb } from "@/server/db/client";
import {
  fetchPrDetail,
  fetchReviewTarget,
  getConfiguredClient,
  GithubError,
  type ReviewTargetResult,
} from "@/server/github";
import { logSafe } from "@/server/log";
import { loadModelSettings } from "@/server/models/store";
import { markOutOfDate } from "@/server/resolve/apply";
import { getOps, type OpsCtx } from "@/server/resolve/ops";
import {
  listReplies,
  originalsOf,
  prepareReplies as prepareReplyRows,
  saveReplyDraft as saveReplyDraftRow,
  sendReplies as sendReplyRows,
} from "@/server/resolve/replies";
import { resolveKey, startResolveJob } from "@/server/resolve/run";
import { readResolveStatus } from "@/server/resolve/status";
import {
  asState,
  getProposal,
  lastPush,
  lastRun,
  liveProposals,
  nextApprovalSeq,
  runningRunId,
  sweepInterrupted,
  toView,
  transition,
  type PushRow,
} from "@/server/resolve/store";
import { cancelActiveRun, isLiveRun } from "@/server/runs/active-runs";
import { preflightReview } from "@/server/review/preflight";
import { listRuleSets } from "@/server/rules/store";
import { readQuickCheck } from "@/server/settings/quick-check";
import { getSettings } from "@/server/settings/store";
import { resolvePushes, resolveReplies } from "@/server/db/schema";

// The server actions of the resolve flow (specs/009-resolve-comments-flow/contracts/actions-and-status.md).
// Each one parses its input with Zod, re-reads the PR from GitHub before it trusts anything stored, answers
// `{ ok: true, ... }` or `{ ok: false, code, message }` and never throws to the client. The writes to GitHub and
// git happen only in `commitAndPush` and `sendReplies`, which the browser calls after a confirm that showed the
// exact content.

type OpenTarget = Extract<ReviewTargetResult, { kind: "open" }>;
type Fail = Extract<ResolveActionResult, { ok: false }>;

const KNOWN: readonly string[] = [
  "token_rejected",
  "rate_limited",
  "sso_required",
  "access_denied",
  "review_rejected",
  "outcome_unknown",
  "pr_not_found",
  "github_unavailable",
  "network",
];

function fromGithub(error: GithubError): Fail {
  const code = (
    KNOWN.includes(error.code) ? error.code : "unknown"
  ) as ResolveActionCode;
  return failure(code, { retryAt: error.retryAt?.toISOString() ?? null });
}

async function guard<T>(
  what: string,
  run: () => Promise<T | Fail>,
): Promise<T | Fail> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof GithubError) return fromGithub(error);
    if (error instanceof WorktreeBusyError) return failure("run_in_progress");
    logSafe(`the resolve action "${what}" failed`, error);
    return failure("unavailable");
  }
}

type Loaded = { open: OpenTarget; ctx: OpsCtx };

/** The PR as GitHub shows it now, with what the worktree operations need. */
async function load(ref: PrInput): Promise<Loaded | Fail> {
  const client = getConfiguredClient();
  if (!client) return failure("token_rejected");
  const target = await fetchReviewTarget(client, ref);
  if (target.kind === "ended") return failure("pr_ended");
  const settings = (await getSettings()).settings;
  return {
    open: target,
    ctx: {
      db: getDb(),
      nodeId: target.nodeId,
      ref,
      target: target.target,
      reposFolder: settings.reposFolder ?? null,
    },
  };
}

const isFail = (value: unknown): value is Fail =>
  typeof value === "object" && value !== null && (value as Fail).ok === false;

const viewsOf = async (ctx: OpsCtx): Promise<ProposalView[]> =>
  (await liveProposals(ctx.db, ctx.nodeId)).map(toView);

const filesOf = (files: CombinedFileView[]) => files;

function pushView(row: PushRow, reminder: boolean): PushView {
  return {
    id: row.id,
    commitOid: row.commitOid ?? "",
    commitUrl: `https://github.com/${row.owner}/${row.repo}/commit/${row.commitOid}`,
    branch: row.branch,
    at: row.at.toISOString(),
    pullReminder: reminder,
  };
}

/** The part of the panel that changes while I work: the worktree, proposals, push, replies and quick check. */
async function stateOf(
  ctx: OpsCtx,
  open: OpenTarget,
): Promise<ResolvePanelState> {
  const { db } = ctx;
  const ops = getOps();
  await sweepInterrupted(
    db,
    open.nodeId,
    (id) => isLiveRun(resolveKey(id)),
    now(),
  );
  await markOutOfDate(db, open.nodeId, open.target.headOid, now());
  const running = await runningRunId(db, open.nodeId);
  const last = await lastRun(db, open.nodeId);
  const lastStatus =
    last && last.id !== running ? await readResolveStatus(last.id) : null;
  const proposals = await viewsOf(ctx);
  const pushRow = await lastPush(db, open.nodeId);
  const configured =
    (await readQuickCheck(ctx.ref.owner, ctx.ref.repo)) !== null;
  return {
    headOid: open.target.headOid,
    worktree: await ops.worktreeState(ctx),
    runningRunId: running,
    lastRun: lastStatus,
    proposals,
    push: pushRow
      ? pushView(pushRow, await ops.pullReminder(ctx, pushRow.branch))
      : null,
    replies: await listReplies(db, open.nodeId),
    quickCheck: await ops.quickCheckView(ctx, configured),
    stale: proposals.some((p) => p.state === "out_of_date"),
  };
}

/** The changing part of the panel only: no Copilot check, no rule sets. Cheap enough to call after each step. */
export async function getResolveState(
  input: unknown,
): Promise<ResolveActionResult<{ state: ResolvePanelState }>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("getResolveState", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    return { ok: true as const, state: await stateOf(loaded.ctx, loaded.open) };
  }) as Promise<ResolveActionResult<{ state: ResolvePanelState }>>;
}

/** What the resolve part of the PR page shows: setup, worktree, proposals, push, replies and quick check. */
export async function getResolvePanel(
  input: unknown,
): Promise<ResolveActionResult<{ panel: ResolvePanelData }>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("getResolvePanel", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const { open, ctx } = loaded;
    const mine =
      open.authorLogin.toLowerCase() === open.viewerLogin.toLowerCase();
    const pushable = checkPushTarget(open.target);
    const fork = !pushable.ok && pushable.failure.reason === "fork_unsupported";

    const [pre, sets, settings] = await Promise.all([
      preflightReview(undefined, "resolve"),
      listRuleSets(),
      getSettings(),
    ]);
    const repo = `${parsed.data.owner}/${parsed.data.repo}`;
    const used = new Set(effectiveRules(sets, repo).used.map((u) => u.set.id));
    const enabled = sets.filter((set) => set.enabled);
    const panel: ResolvePanelData = {
      nodeId: open.nodeId,
      mine,
      fork,
      preflight: pre.ok
        ? { ok: true }
        : {
            ok: false,
            missing: pre.missing,
            message: pre.message,
            link: pre.link,
          },
      models: (pre.ok ? pre.models : []).map((m) => ({
        id: m.id,
        name: m.name,
        usage: m.usage,
      })),
      defaultModel: pre.ok ? pre.defaultModel : null,
      ruleSets: enabled.map((set) => ({
        id: set.id,
        name: set.name,
        ticked: used.has(set.id),
      })),
      noRules:
        used.size === 0 ||
        enabled.every((set) => !used.has(set.id) || set.rules.length === 0),
      alsoResolveDefault: settings.settings.alsoResolveDefault,
      ...(await stateOf(ctx, open)),
    };
    return { ok: true as const, panel };
  }) as Promise<ResolveActionResult<{ panel: ResolvePanelData }>>;
}

/** Starts a resolve run (or a Fix with AI run on findings) and returns its id at once; the browser polls. */
export async function startResolveRun(
  input: unknown,
): Promise<ResolveActionResult<{ runId: number }>> {
  const parsed = startResolveRunInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  const data = parsed.data;
  return guard("startResolveRun", async () => {
    const pre = await preflightReview(undefined, "resolve");
    if (!pre.ok) return failure("preflight", { message: pre.message });
    const choice = modelFor("resolve", await loadModelSettings(), data.model);
    if (choice.model !== data.model)
      return failure("preflight", {
        message:
          "That model is not offered in the run panel. Choose one of the listed models.",
      });
    const loaded = await load(data);
    if (isFail(loaded)) return loaded;
    if ((await getOps().worktreeState(loaded.ctx)) === "changed")
      return failure("worktree_changed");

    const started = await startResolveJob({
      nodeId: loaded.open.nodeId,
      ref: { owner: data.owner, repo: data.repo, number: data.number },
      targets: data.targets,
      model: data.model,
      reposFolder: pre.reposFolder,
      ruleSetIds: data.ruleSetIds,
      instruction: data.instruction ?? null,
    });
    if ("code" in started) {
      if (started.github) return fromGithub(started.github);
      return failure(
        started.code,
        started.message ? { message: started.message } : {},
      );
    }
    return { ok: true as const, runId: started.runId };
  }) as Promise<ResolveActionResult<{ runId: number }>>;
}

export async function cancelResolveRun(
  input: unknown,
): Promise<ResolveActionResult<{ status: ResolveRunStatus }>> {
  const parsed = cancelResolveRunInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("cancelResolveRun", async () => {
    await cancelActiveRun(resolveKey(parsed.data.runId));
    const status = await readResolveStatus(parsed.data.runId);
    return status ? { ok: true as const, status } : failure("not_found");
  }) as Promise<ResolveActionResult<{ status: ResolveRunStatus }>>;
}

/** Approve, reject or undo one proposal. Approval order is apply order. */
export async function setProposalState(
  input: unknown,
): Promise<ResolveActionResult<{ proposal: ProposalView }>> {
  const parsed = setProposalStateInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("setProposalState", async () => {
    const db = getDb();
    const row = await getProposal(db, parsed.data.proposalId);
    if (!row) return failure("not_found");
    if (!canUserSet(asState(row), parsed.data.to))
      return failure("illegal_state");
    const updated = await transition(
      db,
      row.id,
      parsed.data.to,
      parsed.data.to === "approved"
        ? { approvedSeq: await nextApprovalSeq(db, row.nodeId) }
        : { approvedSeq: null },
      now(),
    );
    return updated
      ? { ok: true as const, proposal: toView(updated) }
      : failure("illegal_state");
  }) as Promise<ResolveActionResult<{ proposal: ProposalView }>>;
}

/** Replaces a proposal's diff with one I edited, after checking that it still applies. */
export async function editProposalDiff(
  input: unknown,
): Promise<ResolveActionResult<{ proposal: ProposalView }>> {
  const parsed = editProposalDiffInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("editProposalDiff", async () => {
    const db = getDb();
    const row = await getProposal(db, parsed.data.proposalId);
    if (!row) return failure("not_found");
    if (row.noChange) return failure("illegal_state");
    const loaded = await load(await refOf(row.nodeId));
    if (isFail(loaded)) return loaded;
    const result = await getOps().editDiff(loaded.ctx, row, parsed.data.diff);
    if (!result.ok) {
      if ("code" in result && result.code === "applied")
        return failure("applied");
      if ("code" in result && result.code === "no_worktree")
        return failure("no_worktree");
      return failure("diff_rejected", {
        message: `${failure("diff_rejected").message} ${result.error}`.slice(
          0,
          600,
        ),
      });
    }
    const fresh = await getProposal(db, row.id);
    return { ok: true as const, proposal: toView(fresh ?? row) };
  }) as Promise<ResolveActionResult<{ proposal: ProposalView }>>;
}

async function refOf(
  nodeId: string,
): Promise<{ owner: string; repo: string; number: number }> {
  const run = await lastRun(getDb(), nodeId);
  if (!run) throw new Error("no run for this pull request");
  return { owner: run.owner, repo: run.repo, number: run.number };
}

/** Asks the AI again about one comment; the old proposal is closed and kept. */
export async function regenerateProposal(
  input: unknown,
): Promise<ResolveActionResult<{ runId: number }>> {
  const parsed = regenerateProposalInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("regenerateProposal", async () => {
    const db = getDb();
    const row = await getProposal(db, parsed.data.proposalId);
    if (!row) return failure("not_found");
    if (["applied", "pushed", "superseded"].includes(row.state))
      return failure("illegal_state");
    const pre = await preflightReview(undefined, "resolve");
    if (!pre.ok) return failure("preflight", { message: pre.message });
    const choice = modelFor(
      "resolve",
      await loadModelSettings(),
      parsed.data.model,
    );
    if (choice.model !== parsed.data.model) return failure("preflight");
    const loaded = await load(await refOf(row.nodeId));
    if (isFail(loaded)) return loaded;
    const state = await getOps().worktreeState(loaded.ctx);
    const others = (await liveProposals(db, row.nodeId)).some(
      (p) => asState(p) === "applied",
    );
    if (state === "changed" || others) return failure("worktree_changed");
    const started = await startResolveJob({
      nodeId: row.nodeId,
      ref: loaded.ctx.ref,
      targets: [row.ref],
      model: parsed.data.model,
      reposFolder: pre.reposFolder,
      ruleSetIds: (await lastRun(db, row.nodeId))?.ruleSetIds ?? [],
      instruction: parsed.data.instruction ?? null,
    });
    if ("code" in started) {
      if (started.github) return fromGithub(started.github);
      return failure(started.code);
    }
    return { ok: true as const, runId: started.runId };
  }) as Promise<ResolveActionResult<{ runId: number }>>;
}

type Applied = {
  proposals: ProposalView[];
  files: CombinedFileView[];
  results: { id: number; ok: boolean; error?: string }[];
};

/** Applies the approved proposals to the worktree and shows what the commit would contain. */
export async function applyApproved(
  input: unknown,
): Promise<ResolveActionResult<Applied>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("applyApproved", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const { ctx } = loaded;
    if ((await runningRunId(ctx.db, ctx.nodeId)) !== null)
      return failure("run_in_progress");
    if (
      (await markOutOfDate(ctx.db, ctx.nodeId, ctx.target.headOid, now())) > 0
    )
      return failure("stale_head");
    const live = await liveProposals(ctx.db, ctx.nodeId);
    if (!live.some((p) => asState(p) === "approved" && !p.noChange))
      return failure("nothing_to_apply");
    const result = await getOps().applyApproved(ctx);
    if (!result.ok) return failure("no_worktree");
    return {
      ok: true as const,
      proposals: await viewsOf(ctx),
      files: filesOf(result.combined.files),
      results: result.results,
    };
  }) as Promise<ResolveActionResult<Applied>>;
}

/** Takes the applied proposals out of the worktree again. */
export async function backToProposals(
  input: unknown,
): Promise<ResolveActionResult<Applied>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("backToProposals", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const result = await getOps().backToProposals(loaded.ctx);
    if (!result.ok) return failure("no_worktree");
    return {
      ok: true as const,
      proposals: await viewsOf(loaded.ctx),
      files: filesOf(result.combined.files),
      results: result.results,
    };
  }) as Promise<ResolveActionResult<Applied>>;
}

export async function getCombinedDiff(
  input: unknown,
): Promise<ResolveActionResult<{ files: CombinedFileView[] }>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("getCombinedDiff", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const combined = await getOps().combined(loaded.ctx);
    return {
      ok: true as const,
      files: combined ? filesOf(combined.files) : [],
    };
  }) as Promise<ResolveActionResult<{ files: CombinedFileView[] }>>;
}

/** Runs the repository's quick check on the worktree. Only on a button press; a failure never blocks anything. */
export async function runQuickCheck(
  input: unknown,
): Promise<
  ResolveActionResult<{ quickCheck: ResolvePanelData["quickCheck"] }>
> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("runQuickCheck", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const result = await getOps().quickCheck(loaded.ctx);
    if (!result.ok) {
      if (result.reason === "no_worktree") return failure("no_worktree");
      return failure("not_ready", { message: result.message });
    }
    return { ok: true as const, quickCheck: result.view };
  }) as Promise<
    ResolveActionResult<{ quickCheck: ResolvePanelData["quickCheck"] }>
  >;
}

const messageOf = (failureValue: {
  message?: string;
  failure?: { message: string; detail?: string };
}) => {
  const detail = failureValue.failure?.detail
    ? ` (${failureValue.failure.detail.slice(0, 300)})`
    : "";
  return `${failureValue.failure?.message ?? failureValue.message ?? ""}${detail}`.trim();
};

type Failure = {
  code: string;
  message?: string;
  failure?: { reason: string; message: string; detail?: string };
};

function commitFailure(f: Failure): Fail {
  if (f.code === "stale_head") return failure("stale_head");
  if (f.code === "nothing_to_commit") return failure("nothing_to_commit");
  if (f.code === "no_worktree") return failure("no_worktree");
  if (f.code === "preview_changed") return failure("preview_changed");
  if (f.code === "not_ready")
    return failure("not_ready", { message: f.message ?? "" });
  const reason = f.failure?.reason ?? "internal";
  const message = messageOf(f);
  if (reason === "commit_failed") return failure("commit_failed", { message });
  if (reason === "fork_unsupported") return failure("fork_unsupported");
  if (reason === "stale_head") return failure("stale_head");
  if (reason === "run_in_progress") return failure("run_in_progress");
  return failure("push_failed", { message });
}

/** What the Commit and push confirm shows: message, branch, files and the combined diff. Changes nothing. */
export async function prepareCommit(
  input: unknown,
): Promise<ResolveActionResult<{ preview: CommitPreviewView }>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("prepareCommit", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const { ctx } = loaded;
    if (
      (await markOutOfDate(ctx.db, ctx.nodeId, ctx.target.headOid, now())) > 0
    )
      return failure("stale_head");
    const result = await getOps().prepareCommit(ctx);
    if (!result.ok) return commitFailure(result.failure as Failure);
    const { preview } = result;
    return {
      ok: true as const,
      preview: {
        message: preview.message,
        branch: preview.branch,
        repo: preview.repo,
        files: filesOf(preview.combined.files),
        unpushedCommit: preview.unpushedCommit,
        fingerprint: preview.fingerprint,
      },
    };
  }) as Promise<ResolveActionResult<{ preview: CommitPreviewView }>>;
}

/** The one commit and the one normal push, after the confirm. Never forced. */
export async function commitAndPush(
  input: unknown,
): Promise<ResolveActionResult<{ push: PushView; proposals: ProposalView[] }>> {
  const parsed = commitAndPushInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("commitAndPush", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const { ctx } = loaded;
    if ((await runningRunId(ctx.db, ctx.nodeId)) !== null)
      return failure("run_in_progress");
    if (
      (await markOutOfDate(ctx.db, ctx.nodeId, ctx.target.headOid, now())) > 0
    )
      return failure("stale_head");
    const result = await getOps().commitAndPush(
      ctx,
      parsed.data.message,
      parsed.data.fingerprint,
    );
    if (!result.ok) return commitFailure(result.failure as Failure);
    return {
      ok: true as const,
      push: pushView(result.push, result.pullReminder),
      proposals: await viewsOf(ctx),
    };
  }) as Promise<
    ResolveActionResult<{ push: PushView; proposals: ProposalView[] }>
  >;
}

/** The reply drafts for what I handled (after a push for a change, at any time for a no-change answer). */
export async function prepareReplies(
  input: unknown,
): Promise<ResolveActionResult<{ replies: ReplyView[] }>> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("prepareReplies", async () => {
    const client = getConfiguredClient();
    if (!client) return failure("token_rejected");
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const { ctx } = loaded;
    const detail = await fetchPrDetail(client, parsed.data);
    if (detail.kind === "ended") return failure("pr_ended");
    const pushes = new Map(
      (
        await ctx.db
          .select()
          .from(resolvePushes)
          .where(eq(resolvePushes.nodeId, ctx.nodeId))
      ).map((p) => [p.id, p]),
    );
    const replies = await prepareReplyRows(
      ctx.db,
      {
        nodeId: ctx.nodeId,
        alsoResolveDefault: (await getSettings()).settings.alsoResolveDefault,
        pushes,
        originals: originalsOf(detail.detail.timeline),
        commitUrl: (oid) =>
          `https://github.com/${parsed.data.owner}/${parsed.data.repo}/commit/${oid}`,
      },
      now(),
    );
    return { ok: true as const, replies };
  }) as Promise<ResolveActionResult<{ replies: ReplyView[] }>>;
}

/** Edits one reply draft: its text, the also-resolve tick, or skipping it. Local only. */
export async function saveReplyDraft(
  input: unknown,
): Promise<ResolveActionResult<{ replies: ReplyView[] }>> {
  const parsed = saveReplyDraftInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("saveReplyDraft", async () => {
    const db = getDb();
    const [row] = await db
      .select({ nodeId: resolveReplies.nodeId })
      .from(resolveReplies)
      .where(eq(resolveReplies.id, parsed.data.replyId));
    if (!row) return failure("not_found");
    const saved = await saveReplyDraftRow(db, row.nodeId, parsed.data, now());
    if (!saved) return failure("illegal_state");
    return { ok: true as const, replies: await listReplies(db, row.nodeId) };
  }) as Promise<ResolveActionResult<{ replies: ReplyView[] }>>;
}

/** Sends exactly the replies named, after the confirm that listed their final text and the resolves. */
export async function sendReplies(input: unknown): Promise<
  ResolveActionResult<{
    replies: ReplyView[];
    results: {
      id: number;
      state: string;
      resolveState: string;
      error: string | null;
    }[];
  }>
> {
  const parsed = sendRepliesInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("sendReplies", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const { ctx, open } = loaded;
    const results = await sendReplyRows(ctx.db, {
      nodeId: ctx.nodeId,
      ref: parsed.data,
      prNodeId: open.nodeId,
      ids: parsed.data.replyIds,
      source: "user",
    });
    return {
      ok: true as const,
      replies: await listReplies(ctx.db, ctx.nodeId),
      results,
    };
  }) as Promise<
    ResolveActionResult<{
      replies: ReplyView[];
      results: {
        id: number;
        state: string;
        resolveState: string;
        error: string | null;
      }[];
    }>
  >;
}

/** Opens the PR's worktree in VS Code (preparing it first when needed). */
export async function openInVsCode(
  input: unknown,
): Promise<ResolveActionResult> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("openInVsCode", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const result = await getOps().openInVsCode(loaded.ctx);
    if (result.ok) return { ok: true as const };
    if ("reason" in result)
      return failure("preflight", { message: result.message });
    return failure("editor_unavailable", {
      message: `${failure("editor_unavailable").message} ${result.path}`.trim(),
    });
  }) as Promise<ResolveActionResult>;
}

/** Removes the PR's worktree; refuses while it holds changes unless the loss is confirmed. */
export async function discardResolveWorktree(
  input: unknown,
): Promise<ResolveActionResult> {
  const parsed = discardWorktreeInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("discardResolveWorktree", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    if ((await runningRunId(loaded.ctx.db, loaded.ctx.nodeId)) !== null)
      return failure("run_in_progress");
    const result = await getOps().discard(loaded.ctx, parsed.data.confirmLoss);
    if (result.ok) return { ok: true as const };
    if (result.code === "has_changes") return failure("has_changes");
    if (result.code === "no_worktree") return failure("no_worktree");
    return failure("unavailable", { message: result.message });
  }) as Promise<ResolveActionResult>;
}

/** Moves the worktree to the PR's new head (only when it holds nothing of mine), so proposals can be regenerated. */
export async function refreshForNewHead(
  input: unknown,
): Promise<ResolveActionResult> {
  const parsed = prInput.safeParse(input);
  if (!parsed.success) return failure("invalid_input");
  return guard("refreshForNewHead", async () => {
    const loaded = await load(parsed.data);
    if (isFail(loaded)) return loaded;
    const result = await getOps().refresh(loaded.ctx);
    if (result.ok) return { ok: true as const };
    if (result.code === "worktree_changed") return failure("worktree_changed");
    return failure("unavailable", { message: result.message });
  }) as Promise<ResolveActionResult>;
}
