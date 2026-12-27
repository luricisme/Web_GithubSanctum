import { eq } from "drizzle-orm";
import type { FixAnswer } from "@/lib/ai/output-schema";
import { checkPushTarget } from "@/lib/ai/push-guard";
import type { AiRunResult, PrTarget, Worktree } from "@/lib/ai/types";
import type { PrRef } from "@/lib/pr/address";
import { draftLanguageFor } from "@/server/settings/languages";
import { buildResolvePrompt, type PromptTarget } from "@/lib/resolve/prompt";
import { MAX_TARGETS, parseRef } from "@/lib/resolve/schema";
import { selectTargets } from "@/lib/resolve/targets";
import type { RuleSetView } from "@/lib/rules/schema";
import { getRuntimeConfig } from "@/lib/env";
import {
  startRun,
  type RunHandle,
  type StartRunInput,
} from "@/server/ai/copilot-run";
import { ensureWorktree, isWorktreeDirty } from "@/server/ai/worktree";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { prDoneItems } from "@/server/db/schema";
import {
  fetchPrDetail,
  fetchReviewTarget,
  getConfiguredClient,
  GithubError,
  type PrDetailResult,
  type ReviewTargetResult,
} from "@/server/github";
import { logSafe } from "@/server/log";
import { listRuleSets } from "@/server/rules/store";
import {
  registerRun,
  unregisterRun,
  isLiveRun,
} from "@/server/review/active-runs";
import { recordActivity } from "@/server/review/activity";
import { promptRulesOf } from "@/server/review/run";
import { cannedResolveDeps } from "./canned";
import { readFindingTargets } from "./findings";
import { buildProposalDiffs } from "./diffs";
import {
  insertProposals,
  insertRun,
  patchRun,
  runningRunId,
  sweepInterrupted,
  type Db,
  type NewProposal,
  type RunRow,
} from "./store";

// A resolve run (specs/009-resolve-comments-flow/research.md R1, R2, R11). Like a review run it is a background
// job of this server process: the action writes the `resolve_runs` row, starts the job and returns, and the
// browser polls the row. One read-only Copilot run in the PR's worktree answers every selected target; the app
// then makes a git diff for each proposal. Nothing here writes to GitHub or commits; it only prepares the
// worktree (005) and stores proposals.

export const resolveKey = (id: number) => `resolve:${id}`;

/** Everything the job reaches outside itself, so tests and the fixture stack can replace it. */
export type ResolveDeps = {
  now: () => Date;
  fetchTarget: (ref: PrRef) => Promise<ReviewTargetResult>;
  fetchDetail: (ref: PrRef) => Promise<PrDetailResult>;
  ruleSets: () => Promise<RuleSetView[]>;
  /** Ids of the general comments marked done (a local mark). */
  doneIds: (nodeId: string) => Promise<Set<string>>;
  /** Self-review findings for `finding:<id>` refs (feature 009, US5). */
  findingTargets: (
    nodeId: string,
    ids: number[],
  ) => Promise<Map<string, PromptTarget>>;
  ensureWorktree: (
    reposFolder: string,
    target: PrTarget,
    onProgress: (line: string) => void,
  ) => ReturnType<typeof ensureWorktree>;
  isDirty: (worktree: Worktree) => Promise<boolean>;
  startRun: (input: StartRunInput) => RunHandle;
  buildDiffs: typeof buildProposalDiffs;
  /** Tests only: forwarded to `startRun` (a stand-in Copilot command and its config). */
  runOverrides?: Partial<StartRunInput>;
};

function githubClient() {
  const client = getConfiguredClient();
  if (!client) throw new GithubError("token_rejected");
  return client;
}

async function readDoneIds(nodeId: string): Promise<Set<string>> {
  const rows = await getDb()
    .select({ id: prDoneItems.itemId })
    .from(prDoneItems)
    .where(eq(prDoneItems.nodeId, nodeId));
  return new Set(rows.map((r) => r.id));
}

export function realResolveDeps(): ResolveDeps {
  return {
    now: clockNow,
    fetchTarget: (ref) => fetchReviewTarget(githubClient(), ref),
    fetchDetail: (ref) => fetchPrDetail(githubClient(), ref),
    ruleSets: listRuleSets,
    doneIds: readDoneIds,
    findingTargets: (nodeId, ids) => readFindingTargets(getDb(), nodeId, ids),
    ensureWorktree: (folder, target, onProgress) =>
      ensureWorktree(folder, target, onProgress),
    isDirty: async (worktree) => {
      const status = await isWorktreeDirty(worktree);
      // A worktree that cannot be read is treated as changed: nothing is run on it.
      return !status.ok || status.value.dirty;
    },
    startRun,
    buildDiffs: buildProposalDiffs,
  };
}

export function defaultResolveDeps(): ResolveDeps {
  const real = realResolveDeps();
  // The fixture stack answers from canned data; a real install never sets SANCTUM_FIXTURE_TOOLS.
  return getRuntimeConfig().fixtureToolsPath ? cannedResolveDeps(real) : real;
}

export type ResolveJobInput = {
  nodeId: string;
  ref: PrRef;
  targets: string[];
  model: string;
  reposFolder: string;
  ruleSetIds: number[];
  instruction?: string | null;
};

export type StartedJob = { runId: number; done: Promise<void> };

export type StartFailure = {
  ok: false;
  code:
    | "pr_ended"
    | "run_in_progress"
    | "invalid_input"
    | "not_mine"
    | "fork_unsupported";
  github?: GithubError;
  message?: string;
};

/**
 * Starts a resolve run: checks that the PR is open, mine and not from a fork, refuses a second run on it,
 * writes the run row and starts the job without waiting for it. The caller has passed the preflight.
 */
export async function startResolveJob(
  input: ResolveJobInput,
  deps: ResolveDeps = defaultResolveDeps(),
  db: Db = getDb(),
  isLive: (id: number) => boolean = (id) => isLiveRun(resolveKey(id)),
): Promise<StartedJob | StartFailure> {
  if (input.targets.length < 1 || input.targets.length > MAX_TARGETS)
    return {
      ok: false,
      code: "invalid_input",
      message: `Select between 1 and ${MAX_TARGETS} comments.`,
    };
  if (input.targets.some((ref) => parseRef(ref) === null))
    return { ok: false, code: "invalid_input" };

  let target: ReviewTargetResult;
  try {
    target = await deps.fetchTarget(input.ref);
  } catch (error) {
    if (error instanceof GithubError)
      return { ok: false, code: "invalid_input", github: error };
    throw error;
  }
  if (target.kind === "ended") return { ok: false, code: "pr_ended" };
  if (target.nodeId !== input.nodeId)
    return { ok: false, code: "invalid_input" };
  if (target.authorLogin.toLowerCase() !== target.viewerLogin.toLowerCase())
    return { ok: false, code: "not_mine" };
  // D6: a fix cannot be pushed to a fork, so a fix run is not started on one (FR-028).
  const pushable = checkPushTarget(target.target);
  if (!pushable.ok && pushable.failure.reason === "fork_unsupported")
    return { ok: false, code: "fork_unsupported" };

  await sweepInterrupted(db, input.nodeId, isLive, deps.now());
  if ((await runningRunId(db, input.nodeId)) !== null)
    return { ok: false, code: "run_in_progress" };

  const onlyFindings = input.targets.every((r) => r.startsWith("finding:"));
  const row = await insertRun(db, {
    nodeId: input.nodeId,
    owner: input.ref.owner,
    repo: input.ref.repo,
    number: input.ref.number,
    kind: onlyFindings ? "fix_findings" : "resolve",
    model: input.model,
    ruleSetIds: input.ruleSetIds,
    instruction: input.instruction?.trim() ? input.instruction.trim() : null,
    headOid: target.target.headOid,
    baseOid: target.target.baseOid,
    targetCount: input.targets.length,
    startedAt: deps.now(),
  });

  const cancel = { requested: false, handle: null as RunHandle | null };
  registerRun(resolveKey(row.id), {
    async cancel() {
      cancel.requested = true;
      await cancel.handle?.cancel();
    },
  });
  const done = executeRun(row, input, target, deps, db, cancel)
    .catch(async (error) => {
      logSafe("a resolve run failed inside the app", error);
      await patchRun(db, row.id, {
        status: "failed",
        failureReason: "internal",
        finishedAt: deps.now(),
      }).catch(() => undefined);
    })
    .finally(() => unregisterRun(resolveKey(row.id)));
  return { runId: row.id, done };
}

type OpenTarget = Extract<ReviewTargetResult, { kind: "open" }>;

async function executeRun(
  row: RunRow,
  input: ResolveJobInput,
  open: OpenTarget,
  deps: ResolveDeps,
  db: Db,
  cancel: { requested: boolean; handle: RunHandle | null },
): Promise<void> {
  const { target } = open;
  const started = Date.now();
  const finish = (
    status: "done" | "failed" | "cancelled",
    reason: string | null,
    extra: Partial<typeof row> = {},
  ) =>
    patchRun(db, row.id, {
      status,
      failureReason: reason,
      finishedAt: deps.now(),
      durationMs: Date.now() - started,
      stage: "finishing",
      ...extra,
    });

  // 1. the PR as GitHub shows it now, and what to ask about
  await patchRun(db, row.id, { stage: "worktree" });
  let detail: PrDetailResult;
  try {
    detail = await deps.fetchDetail(input.ref);
  } catch {
    return finish("failed", "preflight");
  }
  if (detail.kind === "ended") return finish("failed", "pr_ended");

  const findingIds = input.targets.flatMap((ref) => {
    const parsed = parseRef(ref);
    return parsed?.kind === "finding" && /^\d+$/.test(parsed.id)
      ? [Number(parsed.id)]
      : [];
  });
  const [done, findings, ruleSets] = await Promise.all([
    deps.doneIds(input.nodeId),
    findingIds.length > 0
      ? deps.findingTargets(input.nodeId, findingIds)
      : Promise.resolve(new Map<string, PromptTarget>()),
    deps.ruleSets(),
  ]);
  const { targets, skipped } = selectTargets(
    detail.detail,
    input.targets,
    done,
    findings,
  );
  const failed: { ref: string; reason: string }[] = [...skipped];
  if (targets.length === 0)
    return finish("failed", "no_targets", {
      failed,
      proposalsFailed: failed.length,
    });

  const sets = ruleSets.filter(
    (set) => set.enabled && input.ruleSetIds.includes(set.id),
  );
  const { rules } = promptRulesOf(sets);
  await patchRun(db, row.id, { noRules: rules.length === 0 });

  // 2. the worktree (005): found or cloned, detached at the head
  let cloned = false;
  const prepared = await deps.ensureWorktree(
    input.reposFolder,
    target,
    (line) => {
      if (/^Cloning into/i.test(line)) {
        cloned = true;
        void patchRun(db, row.id, { stage: "clone" }).catch(() => undefined);
      }
    },
  );
  if (!prepared.ok) return finish("failed", prepared.failure.reason);
  const worktree = prepared.value;
  const where = `${target.owner}/${target.repo}#${target.number}`;
  const audit = {
    owner: target.owner,
    repo: target.repo,
    number: target.number,
    source: `resolve run ${row.id}, ${input.model}`,
  };
  try {
    if (cloned)
      await recordActivity(db, {
        ...audit,
        kind: "clone",
        what: "Cloned the repository into the repos folder",
        where: target.baseRepo,
        detail: { clonePath: worktree.clonePath },
      });
    if (worktree.outcome !== "reused")
      await recordActivity(db, {
        ...audit,
        kind: "worktree_prepared",
        what: `Prepared a worktree (${worktree.outcome})`,
        where,
        detail: {
          headOid: worktree.headOid,
          path: worktree.path,
          outcome: worktree.outcome,
        },
      });
  } catch (error) {
    logSafe("the activity entry of a resolve run could not be written", error);
  }
  if (cancel.requested) return finish("cancelled", "cancelled");
  // Spec clarification 1: a run starts only on a worktree without changes of mine.
  if (await deps.isDirty(worktree)) return finish("failed", "dirty_worktree");

  // 3. one read-only Copilot run for every target
  const prompt = buildResolvePrompt({
    pr: {
      owner: target.owner,
      repo: target.repo,
      number: target.number,
      title: open.title,
      body: open.body,
      baseRefName: target.baseRefName,
      headRefName: target.headRefName,
    },
    rules,
    instruction: input.instruction,
    targets,
    language: await draftLanguageFor(target.owner, target.repo),
  });
  await patchRun(db, row.id, { stage: "asking" });
  const handle = deps.startRun({
    kind: "fix",
    worktree,
    prompt: prompt.text,
    model: input.model,
    refs: targets.map((t) => t.ref),
    ...deps.runOverrides,
  });
  cancel.handle = handle;
  const result: AiRunResult = await handle.done;
  cancel.handle = null;
  const meta = {
    cliVersion: result.meta.cliVersion,
    cliPath: result.meta.cliPath,
  };
  if (!result.ok) {
    if (result.failure.reason === "cancelled" || cancel.requested)
      return finish("cancelled", "cancelled", meta);
    return finish("failed", result.failure.reason, {
      ...meta,
      failed,
      proposalsFailed: failed.length,
    });
  }

  // 4. a git diff for each proposal, against the clean head
  await patchRun(db, row.id, { stage: "preparing" });
  const answer = result.output as FixAnswer;
  const diffs = await deps.buildDiffs(worktree, answer.proposals);
  if (!diffs.ok) return finish("failed", diffs.failure.reason, meta);
  const byRef = new Map(diffs.value.map((d) => [d.ref, d.diff]));
  const targetOf = new Map(targets.map((t) => [t.ref, t]));

  const list: NewProposal[] = [];
  for (const proposal of answer.proposals) {
    const diff = byRef.get(proposal.ref) ?? null;
    // A change that makes no diff changes nothing: it cannot be applied.
    if (!proposal.noChange && (diff === null || diff === "")) {
      failed.push({ ref: proposal.ref, reason: "patch_failed" });
      continue;
    }
    const source = targetOf.get(proposal.ref);
    list.push({
      proposal,
      targetKind: parseRef(proposal.ref)?.kind ?? "thread",
      targetPath: source?.path ?? null,
      targetLine: source?.line ?? null,
      diff: diff ?? "",
      edits: proposal.changes.map((c) => ({
        path: c.path,
        created: c.created,
      })),
    });
  }
  failed.push(...answer.failed);
  await insertProposals(db, row, list, deps.now());

  const extra = {
    ...meta,
    proposalsKept: list.length,
    proposalsFailed: failed.length,
    failed,
  };
  if (cancel.requested) return finish("cancelled", "cancelled", extra);
  if (list.length === 0) return finish("failed", "nothing_usable", extra);
  return finish("done", null, extra);
}
