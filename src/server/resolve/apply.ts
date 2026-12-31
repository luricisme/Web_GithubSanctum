import { createHash } from "node:crypto";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Worktree } from "@/lib/ai/types";
import { pathsInDiff } from "@/lib/ai/anchor";
import { git } from "@/server/ai/git";
import {
  asState,
  liveProposals,
  nextApprovalSeq,
  patchProposal,
  transition,
  type Db,
  type ProposalRow,
} from "./store";

// The apply step (specs/009-resolve-comments-flow/research.md R3): approved proposals are applied to the PR's
// worktree one at a time with `git apply`, in the order they were approved, and taken out again with
// `git apply -R` in the reverse order. Nothing is ever applied with a 3-way merge or overwritten: a proposal
// that does not apply is named and left alone. The index is kept equal to HEAD except for intent-to-add entries
// made to show new files in the combined diff, which live in a throwaway index.

const GIT_MS = 120_000;
const KEEP = 16 * 1024 * 1024;

const APPLY = ["apply", "--whitespace=nowarn"];

/** Index back to HEAD (a mixed reset leaves the files alone); drops intent-to-add entries. */
export async function resetIndex(worktree: Pick<Worktree, "path">) {
  await git(["reset", "-q"], { cwd: worktree.path, timeoutMs: GIT_MS });
}

export type DiffCheck = { ok: true } | { ok: false; error: string };

/** `git apply --check` of a diff against the worktree as it is now. */
export async function checkDiff(
  worktree: Pick<Worktree, "path">,
  diff: string,
): Promise<DiffCheck> {
  await resetIndex(worktree);
  const result = await git([...APPLY, "--check", "-"], {
    cwd: worktree.path,
    timeoutMs: GIT_MS,
    input: diff,
  });
  return result.ok
    ? { ok: true }
    : { ok: false, error: result.stderr || "the diff does not apply" };
}

export type ApplyResult = { id: number; ok: boolean; error?: string };

/**
 * Applies the approved proposals that carry a change, in approval order. A proposal that does not apply gets
 * the state `apply_failed` and git's reason; the others go on.
 */
export async function applyApproved(
  db: Db,
  nodeId: string,
  worktree: Pick<Worktree, "path">,
  at: Date,
): Promise<ApplyResult[]> {
  await resetIndex(worktree);
  const approved = (await liveProposals(db, nodeId))
    .filter((p) => asState(p) === "approved" && !p.noChange)
    .sort((a, b) => (a.approvedSeq ?? 0) - (b.approvedSeq ?? 0) || a.id - b.id);
  const results: ApplyResult[] = [];
  for (const proposal of approved) {
    const checked = await checkDiff(worktree, proposal.diff);
    if (!checked.ok) {
      await transition(
        db,
        proposal.id,
        "apply_failed",
        { applyError: checked.error },
        at,
      );
      results.push({ id: proposal.id, ok: false, error: checked.error });
      continue;
    }
    const applied = await git([...APPLY, "-"], {
      cwd: worktree.path,
      timeoutMs: GIT_MS,
      input: proposal.diff,
    });
    if (!applied.ok) {
      await transition(
        db,
        proposal.id,
        "apply_failed",
        { applyError: applied.stderr },
        at,
      );
      results.push({ id: proposal.id, ok: false, error: applied.stderr });
      continue;
    }
    await transition(db, proposal.id, "applied", { applyError: null }, at);
    results.push({ id: proposal.id, ok: true });
  }
  return results;
}

/**
 * Takes the applied proposals out again, last first. Changes of mine that are not part of a diff stay; a
 * proposal that cannot be reversed (I changed the same lines) stays applied and is reported.
 */
export async function backToProposals(
  db: Db,
  nodeId: string,
  worktree: Pick<Worktree, "path">,
  at: Date,
): Promise<ApplyResult[]> {
  await resetIndex(worktree);
  const applied = (await liveProposals(db, nodeId))
    .filter((p) => asState(p) === "applied")
    .sort((a, b) => (b.approvedSeq ?? 0) - (a.approvedSeq ?? 0) || b.id - a.id);
  const results: ApplyResult[] = [];
  for (const proposal of applied) {
    const reversed = await git([...APPLY, "-R", "-"], {
      cwd: worktree.path,
      timeoutMs: GIT_MS,
      input: proposal.diff,
    });
    if (!reversed.ok) {
      results.push({ id: proposal.id, ok: false, error: reversed.stderr });
      continue;
    }
    await transition(db, proposal.id, "approved", { applyError: null }, at);
    results.push({ id: proposal.id, ok: true });
  }
  return results;
}

/** A proposal's own diff is valid against the clean head; I may edit it only while nothing is applied. */
export async function editDiff(
  db: Db,
  proposal: ProposalRow,
  diff: string,
  worktree: Pick<Worktree, "path">,
  at: Date,
): Promise<DiffCheck | { ok: false; error: string; code: "applied" }> {
  const applied = (await liveProposals(db, proposal.nodeId)).some(
    (p) => asState(p) === "applied",
  );
  if (applied)
    return {
      ok: false,
      code: "applied",
      error: "Use Back to proposals before editing a diff.",
    };
  const checked = await checkDiff(worktree, diff);
  if (!checked.ok) return checked;
  await patchProposal(
    db,
    proposal.id,
    { diff, diffEdited: true, applyError: null },
    at,
  );
  // An edited proposal that failed to apply may be approved again.
  if (asState(proposal) === "apply_failed")
    await transition(db, proposal.id, "proposed", {}, at);
  return { ok: true };
}

export type CombinedFile = {
  path: string;
  source: "ai" | "hand";
  diff: string;
  added: number;
  removed: number;
};
export type Combined = { files: CombinedFile[]; fingerprint: string };

const filesOf = (text: string): { path: string; diff: string }[] => {
  const parts = text
    .split(/^(?=diff --git )/m)
    .filter((p) => p.startsWith("diff --git "));
  return parts.map((diff) => ({
    path:
      pathsInDiff(diff)[0] ??
      diff.split("\n", 1)[0].replace(/^diff --git a\/(.+) b\/.+$/, "$1"),
    diff,
  }));
};

const countOf = (diff: string, sign: "+" | "-") =>
  diff
    .split("\n")
    .filter((l) => l.startsWith(sign) && !l.startsWith(`${sign}${sign}${sign}`))
    .length;

const DIFF = [
  "-c",
  "core.quotepath=false",
  "diff",
  "--no-color",
  "--no-ext-diff",
  "--no-renames",
];

/** `git diff <range>` as text, with the flags the preview and the commit check share. */
export async function diffText(
  worktree: Pick<Worktree, "path">,
  range: string[],
  env?: Record<string, string>,
): Promise<string> {
  const result = await git([...DIFF, ...range], {
    cwd: worktree.path,
    timeoutMs: GIT_MS,
    raw: true,
    keep: KEEP,
    env,
  });
  if (!result.ok) throw new Error(`git diff failed: ${result.stderr}`);
  return result.stdout;
}

export const fingerprintOf = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** `git diff HEAD` with new files included, made in a throwaway index so a read never touches the real one. */
async function worktreeDiff(worktree: Pick<Worktree, "path">): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "sanctum-index-"));
  const env = { GIT_INDEX_FILE: join(dir, "index") };
  const run = (args: string[]) =>
    git(args, { cwd: worktree.path, timeoutMs: GIT_MS, env });
  try {
    // A copy of the real index keeps its file stats, so unchanged files are not read again.
    const real = await git(["rev-parse", "--git-path", "index"], {
      cwd: worktree.path,
      timeoutMs: GIT_MS,
    });
    if (!real.ok) throw new Error(`git rev-parse failed: ${real.stderr}`);
    await copyFile(resolve(worktree.path, real.stdout), env.GIT_INDEX_FILE);
    const added = await run(["add", "-A", "-N"]);
    if (!added.ok) throw new Error(`git add failed: ${added.stderr}`);
    return await diffText(worktree, ["HEAD"], env);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Everything the commit would contain: `git diff HEAD` of the worktree (or `range`, for a commit that waits to
 * be pushed), split by file. A file is "ai" when an applied proposal's diff names it, and "hand" otherwise.
 * shortcut: a hand edit to a file that an applied proposal also changed shows as "ai"; store a snapshot taken
 * right after the apply step if that ever matters.
 */
export async function combinedDiff(
  worktree: Pick<Worktree, "path">,
  appliedDiffs: string[],
  range?: string[],
): Promise<Combined> {
  const text = range
    ? await diffText(worktree, range)
    : await worktreeDiff(worktree);
  const ai = new Set(appliedDiffs.flatMap((d) => pathsInDiff(d)));
  const files = filesOf(text).map(({ path, diff }): CombinedFile => ({
    path,
    source: ai.has(path) ? "ai" : "hand",
    diff,
    added: countOf(diff, "+"),
    removed: countOf(diff, "-"),
  }));
  return { files, fingerprint: fingerprintOf(text) };
}

/** The approval number for the next approved proposal of a PR. */
export { nextApprovalSeq };

/**
 * Proposals made against an older head than the PR has now are out of date (FR-027): they are not applied or
 * pushed, and the user is offered a refresh and a regenerate. Pushed proposals stay as they are.
 */
export async function markOutOfDate(
  db: Db,
  nodeId: string,
  liveHeadOid: string,
  at: Date,
): Promise<number> {
  let marked = 0;
  for (const proposal of await liveProposals(db, nodeId)) {
    if (proposal.headOid === liveHeadOid) continue;
    if (asState(proposal) === "pushed") continue;
    if (await transition(db, proposal.id, "out_of_date", {}, at)) marked += 1;
  }
  return marked;
}
