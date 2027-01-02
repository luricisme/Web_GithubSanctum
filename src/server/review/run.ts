import { and, eq, inArray } from "drizzle-orm";
import type { PrRef } from "@/lib/pr/address";
import type { ReviewThread } from "@/lib/pr/schema";
import {
  buildReviewPrompt,
  type PromptIssue,
  type PromptRule,
} from "@/lib/ai/review-prompt";
import { draftLanguageFor } from "@/server/settings/languages";
import { issuesForBatch } from "@/lib/issues/batch";
import { findKeys } from "@/lib/issues/keys";
import { safeIssueFileName } from "@/lib/issues/markdown";
import {
  issueSnapshotSchema,
  type FoundKey,
  type IssueSnapshot,
} from "@/lib/issues/schema";
import type { DroppedFinding } from "@/lib/ai/anchor";
import type { PartitionOptions } from "@/lib/ai/anchor";
import { addedLinesSince } from "@/lib/review/since-range";
import { git } from "@/server/ai/git";
import type { AiFailure, AiFailureReason } from "@/lib/ai/failures";
import type { ReviewAnswer } from "@/lib/ai/output-schema";
import type { AiRunResult, PrTarget, Worktree } from "@/lib/ai/types";
import type { RuleSetView } from "@/lib/rules/schema";
import { splitIntoBatches, type BatchFile } from "@/lib/review/batches";
import { isDuplicateFinding } from "@/lib/review/dedupe";
import {
  BATCH_DIFF_CHARS,
  MAX_BATCHES,
  type DraftMode,
} from "@/lib/review/limits";
import { mapRule, type AppliedRule } from "@/lib/review/rule-mapping";
import { findSimilarThread } from "@/lib/review/similar";
import { now as clockNow } from "@/server/clock";
import { getDb } from "@/server/db/client";
import { draftComments, reviewRuns } from "@/server/db/schema";
import {
  fetchPrFiles,
  fetchReviewTarget,
  fetchReviewContext,
  fetchReviewThreads,
  getConfiguredClient,
  GithubError,
  type ReviewContext,
  type ReviewTargetResult,
} from "@/server/github";
import { mapRestFile } from "@/server/github/map";
import type { RestFileItem } from "@/server/github/schemas";
import { logSafe } from "@/server/log";
import {
  startRun,
  type RunHandle,
  type StartRunInput,
} from "@/server/ai/copilot-run";
import { ensureWorktree } from "@/server/ai/worktree";
import { fetchLinkedIssues, type LoadResult } from "@/server/issues";
import { jiraBaseUrl } from "@/server/issues/ready";
import { linkedIssuesOn as readLinkedIssuesOn } from "@/server/settings/linked-issues";
import { listRuleSets } from "@/server/rules/store";
import { getRuntimeConfig } from "@/lib/env";
import { recordWorktreePrepared } from "@/server/runs/audit";
import { cannedReviewDeps } from "./canned";
import {
  atRunLimit,
  isDeadRun,
  registerRun,
  unregisterRun,
} from "@/server/runs/active-runs";
import { removeEarlierAiComments } from "./edit";
import { ensureDraft, insertComments, type Db } from "./store";

// A review run (specs/007-ai-review-line-comments/contracts/review-run.md, "Orchestration"). It is a
// background job of this server process: the action writes the `review_runs` row, starts the job and
// returns; the browser polls the row (research R2). Each batch is one Copilot run in the PR's worktree;
// what it finds goes into the local draft after the checks, so a cancel or a later failed batch keeps
// what finished. Nothing here writes to GitHub or git beyond preparing the worktree (005).

/** Everything the job reaches outside itself, so tests and the fixture stack can replace it. */
export type ReviewDeps = {
  now: () => Date;
  fetchTarget: (ref: PrRef) => Promise<ReviewTargetResult>;
  fetchFiles: (
    ref: PrRef,
  ) => Promise<{ files: RestFileItem[]; truncated: boolean }>;
  fetchThreads: (ref: PrRef) => Promise<ReviewThread[]>;
  ruleSets: () => Promise<RuleSetView[]>;
  /** Where my last review stopped, for "only changes since my last review" (US5). */
  fetchContext: (
    ref: PrRef,
    headOid: string,
    viewerLogin: string,
  ) => Promise<ReviewContext>;
  /** The RIGHT lines added or changed between my last review's commit and the head, or null when that commit is not in the worktree. */
  sinceLines: (
    worktree: Worktree,
    lastOid: string,
    headOid: string,
  ) => Promise<Set<string> | null>;
  ensureWorktree: (
    reposFolder: string,
    target: PrTarget,
    onProgress: (line: string) => void,
  ) => ReturnType<typeof ensureWorktree>;
  startRun: (input: StartRunInput) => RunHandle;
  /** Fixture stack and tests: a smaller batch budget than `BATCH_DIFF_CHARS`, so a modest PR still runs in batches. */
  batchDiffChars?: number;
  /** Tests only: forwarded to `startRun` (a stand-in Copilot command and its config). */
  runOverrides?: Partial<StartRunInput>;
  // Feature 011 (specs/011-linked-issues/contracts/run-and-prompt.md). Absent means the feature is off, so a
  // caller that does not know about it behaves exactly as before.
  /** Loads the issues named by the PR; the real one is `fetchLinkedIssues`. */
  fetchIssues?: (input: {
    found: FoundKey[];
    signal: AbortSignal;
  }) => Promise<LoadResult>;
  /** Is "Fetch linked Jira issues" on for this repository? */
  linkedIssuesOn?: (owner: string, repo: string) => Promise<boolean>;
  /** The Jira site (an origin) when the Jira values are present, else null; no network call. */
  jiraBaseUrl?: () => string | null;
};

function githubClient() {
  const client = getConfiguredClient();
  if (!client) throw new GithubError("token_rejected");
  return client;
}

/** `git diff <last> <head>` in the worktree, as the set of added lines; null when `<last>` is not there (a force-push). */
async function realSinceLines(
  worktree: Worktree,
  lastOid: string,
  headOid: string,
): Promise<Set<string> | null> {
  const present = await git(["cat-file", "-e", `${lastOid}^{commit}`], {
    cwd: worktree.path,
    timeoutMs: 30_000,
  });
  if (!present.ok) return null;
  const diff = await git(
    [
      "-c",
      "core.quotepath=false",
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--find-renames",
      "--unified=0",
      lastOid,
      headOid,
      "--",
    ],
    {
      cwd: worktree.path,
      timeoutMs: 120_000,
      raw: true,
      keep: 32 * 1024 * 1024,
    },
  );
  return diff.ok ? addedLinesSince(diff.stdout) : null;
}

export function defaultReviewDeps(): ReviewDeps {
  const real: ReviewDeps = {
    now: clockNow,
    fetchTarget: (ref) => fetchReviewTarget(githubClient(), ref),
    fetchFiles: (ref) => fetchPrFiles(githubClient(), ref),
    fetchThreads: (ref) => fetchReviewThreads(githubClient(), ref),
    ruleSets: listRuleSets,
    fetchContext: (ref, headOid, viewer) =>
      fetchReviewContext(githubClient(), ref, headOid, viewer),
    sinceLines: realSinceLines,
    ensureWorktree: (folder, target, onProgress) =>
      ensureWorktree(folder, target, onProgress),
    startRun,
    fetchIssues: ({ found, signal }) => fetchLinkedIssues({ found, signal }),
    linkedIssuesOn: readLinkedIssuesOn,
    jiraBaseUrl,
  };
  // The fixture stack answers from canned data; a real install never sets SANCTUM_FIXTURE_TOOLS.
  return getRuntimeConfig().fixtureToolsPath ? cannedReviewDeps(real) : real;
}

export type ReviewJobInput = {
  nodeId: string;
  ref: PrRef;
  mode: DraftMode;
  model: string;
  reposFolder: string;
  ruleSetIds: number[];
  instruction?: string | null;
  range: "whole" | "since_last";
  /** "limit the review to these files" (paths as GitHub lists them); empty or absent: every file. */
  files?: string[];
  retryOf?: number | null;
  /** since_last: the commit of my last review (US5); startReviewJob reads it from GitHub, never from the browser. */
  sinceOid?: string | null;
  /** "Start the AI part over": the earlier AI comments, deleted ones too, go first (research R19). */
  restart?: boolean;
};

export type StartedJob = {
  runId: number;
  /** Resolves when the job has ended; the browser never waits on it. */
  done: Promise<void>;
};

export type StartFailure = {
  ok: false;
  code: "pr_ended" | "run_in_progress" | "too_many_runs" | "invalid_input";
  github?: GithubError;
  /** Plain words for the person, when the code alone does not say it. */
  message?: string;
};

const FATAL = new Set<AiFailureReason>([
  "copilot_not_installed",
  "copilot_not_signed_in",
  "copilot_too_old",
  "model_unavailable",
  "repos_folder_unset",
  "repos_folder_unusable",
  "run_in_progress",
  "repo_ambiguous",
  "clone_failed",
  "fetch_failed",
  "git_credentials",
  "head_missing",
  "worktree_dirty",
  // The worktree has changed: every later batch would refuse to start.
  "review_modified_files",
  "worktree_locked",
  "worktree_not_managed",
]);

const MAX_DROPPED_STORED = 200;

type RunRow = typeof reviewRuns.$inferSelect;

async function patchRun(
  db: Db,
  id: number,
  set: Partial<typeof reviewRuns.$inferInsert>,
): Promise<void> {
  await db.update(reviewRuns).set(set).where(eq(reviewRuns.id, id));
}

/** A `running` row with no live handle in this process is a run the restart killed. */
export async function sweepInterrupted(
  db: Db,
  nodeId: string,
  isLive: (id: number) => boolean,
  at: Date,
): Promise<void> {
  const rows = await db
    .select({ id: reviewRuns.id, ownerPid: reviewRuns.ownerPid })
    .from(reviewRuns)
    .where(
      and(eq(reviewRuns.nodeId, nodeId), eq(reviewRuns.status, "running")),
    );
  const dead = rows
    .filter((row) => isDeadRun(row, isLive))
    .map((row) => row.id);
  if (dead.length > 0)
    await db
      .update(reviewRuns)
      .set({ status: "failed", failureReason: "interrupted", finishedAt: at })
      .where(inArray(reviewRuns.id, dead));
}

const changeTypeOf = (status: string): BatchFile["changeType"] =>
  status === "added"
    ? "added"
    : status === "removed"
      ? "deleted"
      : status === "renamed"
        ? "renamed"
        : "modified";

function batchFilesOf(
  files: RestFileItem[],
  scope: string[] | undefined,
): BatchFile[] {
  const wanted = scope && scope.length > 0 ? new Set(scope) : null;
  return files
    .map((file) => {
      const mapped = mapRestFile(file);
      return {
        path: mapped.path,
        previousPath: mapped.previousPath,
        changeType: changeTypeOf(file.status),
        patch: mapped.diff.kind === "text" ? mapped.diff.patch : null,
      } satisfies BatchFile;
    })
    .filter((file) => (wanted ? wanted.has(file.path) : true));
}

export function promptRulesOf(sets: RuleSetView[]): {
  rules: PromptRule[];
  applied: AppliedRule[];
} {
  const rules: PromptRule[] = [];
  const applied: AppliedRule[] = [];
  for (const set of sets)
    for (const rule of set.rules) {
      rules.push({
        title: rule.title,
        setName: set.name,
        severity: rule.severity,
        rationale: rule.rationale,
        fileScope: rule.fileScope,
        goodExample: rule.goodExample,
        badExample: rule.badExample,
      });
      applied.push({ title: rule.title, setName: set.name });
    }
  return { rules, applied };
}

/**
 * Starts a review run: checks that the PR is open, refuses a second run on it, writes the run row and
 * starts the job without waiting for it. The caller has already passed the preflight.
 */
export async function startReviewJob(
  input: ReviewJobInput,
  deps: ReviewDeps = defaultReviewDeps(),
  db: Db = getDb(),
  isLive: (id: number) => boolean = () => false,
): Promise<StartedJob | StartFailure> {
  let target: ReviewTargetResult;
  try {
    target = await deps.fetchTarget(input.ref);
  } catch (error) {
    if (error instanceof GithubError)
      return { ok: false, code: "invalid_input", github: error };
    throw error;
  }
  if (target.kind === "ended") return { ok: false, code: "pr_ended" };
  // The browser names the PR it is looking at; the live PR must be that one.
  if (target.nodeId !== input.nodeId)
    return { ok: false, code: "invalid_input" };
  const me = target.viewerLogin.toLowerCase();
  const mine = target.authorLogin.toLowerCase() === me;
  // The mode follows the author: my own PR is a self-review, anyone else's is a review (research R20).
  if ((input.mode === "self") !== mine)
    return { ok: false, code: "invalid_input" };

  // "Only changes since my last review": the commit comes from GitHub, and must still be reachable.
  let sinceOid: string | null = null;
  if (input.range === "since_last") {
    try {
      const ctx = await deps.fetchContext(
        input.ref,
        target.target.headOid,
        target.viewerLogin,
      );
      if (!ctx.sinceLastUsable || !ctx.lastReview)
        return {
          ok: false,
          code: "invalid_input",
          message:
            "The commit of your last review is no longer available, so only the whole pull request can be reviewed.",
        };
      sinceOid = ctx.lastReview.commitId;
    } catch (error) {
      if (error instanceof GithubError)
        return { ok: false, code: "invalid_input", github: error };
      throw error;
    }
  }

  await sweepInterrupted(db, input.nodeId, isLive, deps.now());
  const running = await db
    .select({ id: reviewRuns.id })
    .from(reviewRuns)
    .where(
      and(
        eq(reviewRuns.nodeId, input.nodeId),
        eq(reviewRuns.status, "running"),
      ),
    )
    .limit(1);
  if (running.length > 0) return { ok: false, code: "run_in_progress" };
  if (atRunLimit()) return { ok: false, code: "too_many_runs" };

  const [row] = await db
    .insert(reviewRuns)
    .values({
      nodeId: input.nodeId,
      ownerPid: process.pid,
      owner: input.ref.owner,
      repo: input.ref.repo,
      number: input.ref.number,
      mode: input.mode,
      model: input.model,
      ruleSetIds: input.ruleSetIds,
      instruction: input.instruction?.trim() ? input.instruction.trim() : null,
      range: input.range,
      sinceOid,
      fileScope: input.files && input.files.length > 0 ? input.files : null,
      headOid: target.target.headOid,
      baseOid: target.target.baseOid,
      retryOf: input.retryOf ?? null,
      startedAt: deps.now(),
    })
    .onConflictDoNothing()
    .returning();
  if (!row) return { ok: false, code: "run_in_progress" };

  const cancel = {
    requested: false,
    handle: null as RunHandle | null,
    abort: new AbortController(),
  };
  registerRun(row.id, {
    what: `AI review of ${row.owner}/${row.repo}#${row.number}`,
    async cancel() {
      cancel.requested = true;
      cancel.abort.abort(); // the issues stage (feature 011) stops with it
      await cancel.handle?.cancel();
    },
  });
  const done = executeRun(row, { ...input, sinceOid }, target, deps, db, cancel)
    .catch(async (error) => {
      logSafe("a review run failed inside the app", error);
      await patchRun(db, row.id, {
        status: "failed",
        failureReason: "internal",
        finishedAt: deps.now(),
      }).catch(() => undefined);
    })
    .finally(() => unregisterRun(row.id));
  return { runId: row.id, done };
}

type OpenTarget = Extract<ReviewTargetResult, { kind: "open" }>;

async function executeRun(
  row: RunRow,
  input: ReviewJobInput,
  open: OpenTarget,
  deps: ReviewDeps,
  db: Db,
  cancel: {
    requested: boolean;
    handle: RunHandle | null;
    abort: AbortController;
  },
): Promise<void> {
  const { target } = open;
  const started = Date.now();
  const finish = async (
    status: "done" | "failed" | "cancelled",
    reason: string | null,
    extra: Partial<typeof reviewRuns.$inferInsert> = {},
  ) =>
    patchRun(db, row.id, {
      status,
      failureReason: reason,
      finishedAt: deps.now(),
      durationMs: Date.now() - started,
      stage: "finishing",
      ...extra,
    });

  // 0. "Start the AI part over": my own, edited and pending comments stay; the rest of the AI's go
  if (input.restart)
    await removeEarlierAiComments(input.nodeId, db).catch((error) =>
      logSafe("the earlier findings could not be removed", error),
    );

  // 1. what to review, the rules, the threads of others
  await patchRun(db, row.id, { stage: "worktree" });
  let batchFiles: BatchFile[];
  let allFiles: RestFileItem[];
  try {
    const { files } = await deps.fetchFiles(input.ref);
    allFiles = files;
    batchFiles = batchFilesOf(files, input.files);
  } catch {
    return finish("failed", "preflight");
  }
  const threads = await deps
    .fetchThreads(input.ref)
    .catch(() => [] as ReviewThread[]);
  const sets = (await deps.ruleSets()).filter(
    (set) => set.enabled && input.ruleSetIds.includes(set.id),
  );
  const { rules, applied } = promptRulesOf(sets);
  await patchRun(db, row.id, { noRules: rules.length === 0 });

  // 1b. the issues the PR names (feature 011); before the worktree, so a slow Jira holds no lock
  const issues = await issuesStage(row, open, allFiles, deps, db, cancel);
  if (cancel.requested) return finish("cancelled", "cancelled");

  // 2. the worktree (005): the repository is found or cloned, then a detached worktree at the head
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
  const worktree: Worktree = prepared.value;
  try {
    await recordWorktreePrepared(
      db,
      `run ${row.id}, ${input.model}`,
      target,
      worktree,
      cloned,
    );
  } catch (error) {
    logSafe("the activity of the worktree was not recorded", error);
  }

  // 2b. since my last review: the lines changed since then, or a clear failure when that commit is gone
  let partition: PartitionOptions | undefined;
  if (input.range === "since_last" && input.sinceOid) {
    const lines = await deps.sinceLines(
      worktree,
      input.sinceOid,
      target.headOid,
    );
    if (!lines) return finish("failed", "since_missing");
    partition = { sinceRight: lines };
  }

  // 3. batches
  const { batches, overflow, partialFiles } = splitIntoBatches(
    batchFiles,
    deps.batchDiffChars ?? BATCH_DIFF_CHARS,
    MAX_BATCHES,
  );
  const failedBatches: { batch: number; files: string[]; reason: string }[] =
    [];
  if (overflow.length > 0)
    failedBatches.push({
      batch: MAX_BATCHES + 1,
      files: overflow,
      reason: "too_many_files",
    });
  await patchRun(db, row.id, { batches: batches.length, partialFiles });

  // 4. each batch is one Copilot run; what it finds goes into the draft, checked
  let kept = 0;
  let droppedTotal = 0;
  const dropped: DroppedFinding[] = [];
  let cliVersion: string | null = null;
  let cliPath: string | null = null;
  let aborted: AiFailure | null = null;

  const language = await draftLanguageFor(target.owner, target.repo);

  // Read once, before this run adds anything; starting over shows the model nothing old (R19).
  const earlier = input.restart
    ? []
    : (
        await db
          .select()
          .from(draftComments)
          .where(eq(draftComments.nodeId, input.nodeId))
          .orderBy(draftComments.id)
      ).map((c) => ({
        path: c.path,
        side: c.side as "LEFT" | "RIGHT",
        line: c.line,
        ruleTitle: c.ruleTitle,
        body: c.body,
        deleted: c.state === "deleted",
        deleteReason: c.deleteReason,
      }));

  for (const [index, entries] of batches.entries()) {
    if (cancel.requested) break;
    await patchRun(db, row.id, { stage: "reviewing", batch: index + 1 });
    const batchIssues = issues
      ? issuesForBatch(
          issues.issues,
          entries.map((e) => e.file.path),
        )
      : [];
    const prompt = buildReviewPrompt({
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
      entries,
      sinceRight: partition?.sinceRight,
      language,
      issues: batchIssues.map(toPromptIssue),
      earlier,
    });
    const handle = deps.startRun({
      kind: "review",
      worktree,
      prompt: prompt.text,
      model: input.model,
      partition,
      ...(batchIssues.length > 0
        ? {
            files: batchIssues.map((issue) => ({
              name: safeIssueFileName(issue.key),
              text: issue.markdown,
            })),
          }
        : {}),
      ...deps.runOverrides,
    });
    cancel.handle = handle;
    const result: AiRunResult = await handle.done;
    cancel.handle = null;
    cliVersion ??= result.meta.cliVersion;
    cliPath ??= result.meta.cliPath;

    if (!result.ok) {
      if (result.failure.reason === "cancelled" || cancel.requested) break;
      if (FATAL.has(result.failure.reason)) {
        aborted = result.failure;
        break;
      }
      failedBatches.push({
        batch: index + 1,
        files: entries.map((e) => e.file.path),
        reason: result.failure.reason,
      });
      continue;
    }

    const answer = result.output as ReviewAnswer;
    droppedTotal += answer.dropped.length;
    for (const d of answer.dropped)
      if (dropped.length < MAX_DROPPED_STORED) dropped.push(d);
    const added = await addFindings(
      db,
      row,
      input,
      open,
      answer,
      applied,
      threads,
    );
    kept += added;
    await patchRun(db, row.id, {
      findingsKept: kept,
      findingsDropped: droppedTotal,
      dropped,
    });
  }

  // 5. the end
  const extra = {
    findingsKept: kept,
    findingsDropped: droppedTotal,
    dropped,
    failedBatches,
    cliVersion,
    cliPath,
  };
  if (cancel.requested) return finish("cancelled", "cancelled", extra);
  if (aborted)
    return finish("failed", aborted.reason, {
      ...extra,
      failureDetail:
        aborted.reason === "review_modified_files" ? aborted.detail : null,
    });
  if (
    batches.length > 0 &&
    failedBatches.filter((f) => f.reason !== "too_many_files").length ===
      batches.length
  ) {
    return finish("failed", failedBatches[0].reason, extra);
  }
  if (kept === 0 && droppedTotal > 0)
    return finish("failed", "nothing_usable", extra);
  return finish("done", null, extra);
}

type IssueRecord = IssueSnapshot["issues"][number];

const toPromptIssue = (issue: IssueRecord): PromptIssue => ({
  key: issue.key,
  type: issue.type,
  status: issue.status,
  resolution: issue.resolution,
  origin: issue.origin,
  linkedFrom: issue.linkedFrom,
  sourceFiles: issue.sourceFiles,
  openDefect: issue.openDefect,
  file: safeIssueFileName(issue.key),
});

/**
 * Step 1b of a run (specs/011-linked-issues/contracts/run-and-prompt.md): a retry copies its parent's issues
 * as stored and never calls Jira; otherwise, on a repository where the feature is on and Jira is set up, the
 * keys are found on this server and the issues loaded (bounded and cancellable inside `fetchLinkedIssues`).
 * Whatever goes wrong here is logged and means "no issues": the review always goes on.
 */
async function issuesStage(
  row: RunRow,
  open: OpenTarget,
  files: RestFileItem[],
  deps: ReviewDeps,
  db: Db,
  cancel: { abort: AbortController },
): Promise<IssueSnapshot | null> {
  try {
    if (row.retryOf) {
      const [parent] = await db
        .select({ value: reviewRuns.linkedIssues })
        .from(reviewRuns)
        .where(eq(reviewRuns.id, row.retryOf));
      const parsed =
        parent?.value == null
          ? null
          : issueSnapshotSchema.safeParse(parent.value);
      const copy = parsed?.success ? parsed.data : null;
      await patchRun(db, row.id, { linkedIssues: copy });
      return copy;
    }
    const base = deps.jiraBaseUrl?.() ?? null;
    if (
      !deps.fetchIssues ||
      !base ||
      !deps.linkedIssuesOn ||
      !(await deps.linkedIssuesOn(open.target.owner, open.target.repo))
    )
      return null;
    await patchRun(db, row.id, { stage: "issues" });
    const { keys, leftOut } = findKeys({
      files: files.map((f) => ({ path: f.filename, patch: f.patch ?? null })),
      branch: open.target.headRefName,
      title: open.title,
      body: open.body,
    });
    const loaded =
      keys.length > 0
        ? await deps.fetchIssues({ found: keys, signal: cancel.abort.signal })
        : { issues: [], failures: [], notices: [], leftOutLinked: 0 };
    const snapshot = issueSnapshotSchema.parse({
      version: 1,
      loadedAt: deps.now().toISOString(),
      jiraBaseUrl: base,
      found: keys,
      ...loaded,
      leftOutKeys: leftOut,
    });
    await patchRun(db, row.id, { linkedIssues: snapshot });
    return snapshot;
  } catch (error) {
    logSafe("the linked issues could not be loaded; the review goes on", error);
    await patchRun(db, row.id, { linkedIssues: null }).catch(() => undefined);
    return null;
  }
}

/** The findings of one batch into the draft; returns how many were added (not skipped as duplicates). */
async function addFindings(
  db: Db,
  run: RunRow,
  input: ReviewJobInput,
  open: OpenTarget,
  answer: ReviewAnswer,
  applied: AppliedRule[],
  threads: ReviewThread[],
): Promise<number> {
  if (answer.findings.length === 0) return 0;
  await ensureDraft(input.nodeId, input.ref, input.mode, db);
  const existing = await db
    .select({
      path: draftComments.path,
      side: draftComments.side,
      line: draftComments.line,
      ruleTitle: draftComments.ruleTitle,
    })
    .from(draftComments)
    .where(eq(draftComments.nodeId, input.nodeId));
  const known = existing.map((e) => ({
    ...e,
    side: e.side as "LEFT" | "RIGHT",
  }));
  const rows = [];
  for (const finding of answer.findings) {
    const rule = mapRule(finding.rule, applied);
    const placed = {
      path: finding.path,
      side: finding.side,
      line: finding.line,
      ruleTitle: rule?.title ?? null,
    };
    if (isDuplicateFinding(placed, known)) continue;
    known.push(placed);
    rows.push({
      source: "ai" as const,
      runId: run.id,
      path: finding.path,
      side: finding.side,
      line: finding.line,
      startLine: finding.startLine ?? null,
      anchoredOid: open.target.headOid,
      severity: finding.severity,
      ruleTitle: rule?.title ?? null,
      ruleSetName: rule?.setName ?? null,
      explanation: finding.explanation,
      body: finding.comment,
      suggestion: finding.suggestion ?? null,
      similarThreadId: findSimilarThread(finding, threads),
    });
  }
  await insertComments(input.nodeId, rows, db);
  return rows.length;
}

/** The real range read, exported so the integration test can exercise it against a local repository. */
export const realSinceLinesForTests = realSinceLines;
