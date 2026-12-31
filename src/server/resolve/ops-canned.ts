import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { fail } from "@/lib/ai/failures";
import { draftCommitMessage } from "@/lib/resolve/draft-text";
import type { TargetKind } from "@/lib/resolve/schema";
import { now as clockNow } from "@/server/clock";
import { resolveQuickChecks } from "@/server/db/schema";
import { recordActivity } from "@/server/activity/record";
import { readQuickCheck } from "@/server/settings/quick-check";
import type { Combined } from "./apply";
import type { OpsCtx, ResolveOps } from "./ops";
import {
  asState,
  insertPush,
  liveProposals,
  patchProposal,
  transition,
} from "./store";

// The operations of the FIXTURE STACK: no git, no worktree on disk. The proposals' states move in the database
// exactly as the real apply step and commit move them, and the answers are built from the stored diffs, so the
// end-to-end tests walk the same screens and the same write confirms. Hooks for tests: a diff containing
// FAILAPPLY does not apply, a commit message containing REJECT is refused as a moved branch, and a quick check
// command containing "fail" fails.

async function applied(c: OpsCtx) {
  return (await liveProposals(c.db, c.nodeId)).filter(
    (p) => asState(p) === "applied",
  );
}

function combinedOf(diffs: string[]): Combined {
  const files = diffs.flatMap((diff) =>
    [...diff.matchAll(/^diff --git a\/(.+?) b\/.+$/gm)].map((m) => ({
      path: m[1],
      source: "ai" as const,
      diff,
      added: (diff.match(/^\+(?!\+\+)/gm) ?? []).length,
      removed: (diff.match(/^-(?!--)/gm) ?? []).length,
    })),
  );
  return {
    files,
    fingerprint: createHash("sha256").update(diffs.join("\n")).digest("hex"),
  };
}

const combinedNow = async (c: OpsCtx) =>
  combinedOf((await applied(c)).map((p) => p.diff));

export const cannedOps: ResolveOps = {
  async worktreeState(c) {
    // "none" until something is applied: the dock stays out of the way before that, as a fresh PR has no worktree.
    return (await applied(c)).length > 0 ? "changed" : "none";
  },
  async applyApproved(c) {
    const approved = (await liveProposals(c.db, c.nodeId))
      .filter((p) => asState(p) === "approved" && !p.noChange)
      .sort((a, b) => (a.approvedSeq ?? 0) - (b.approvedSeq ?? 0));
    const results = [];
    for (const p of approved) {
      const bad = p.diff.includes("FAILAPPLY");
      await transition(c.db, p.id, bad ? "apply_failed" : "applied", {
        applyError: bad ? "error: patch does not apply (canned)" : null,
      });
      results.push({
        id: p.id,
        ok: !bad,
        ...(bad ? { error: "patch does not apply" } : {}),
      });
    }
    return { ok: true, results, combined: await combinedNow(c) };
  },
  async backToProposals(c) {
    const results = [];
    for (const p of await applied(c)) {
      await transition(c.db, p.id, "approved", { applyError: null });
      results.push({ id: p.id, ok: true });
    }
    return { ok: true, results, combined: await combinedNow(c) };
  },
  combined: combinedNow,
  async editDiff(c, proposal, diff) {
    if ((await applied(c)).length > 0)
      return {
        ok: false,
        code: "applied",
        error: "Use Back to proposals before editing a diff.",
      };
    if (!/^diff --git /m.test(diff))
      return { ok: false, error: "error: not a diff (canned)" };
    await patchProposal(c.db, proposal.id, {
      diff,
      diffEdited: true,
      applyError: null,
    });
    if (asState(proposal) === "apply_failed")
      await transition(c.db, proposal.id, "proposed");
    return { ok: true };
  },
  async prepareCommit(c) {
    const list = await applied(c);
    if (list.length === 0)
      return {
        ok: false,
        failure: {
          code: "nothing_to_commit",
          message: "There is nothing to commit.",
        },
      };
    const draft = draftCommitMessage(
      list.map((p) => ({
        targetKind: p.targetKind as TargetKind,
        path: p.targetPath,
        line: p.targetLine,
        explanation: p.explanation,
        noChange: p.noChange,
      })),
    );
    return {
      ok: true,
      preview: {
        message: draft.text,
        subject: draft.subject,
        branch: c.target.headRefName,
        repo: c.target.headRepo,
        combined: combinedOf(list.map((p) => p.diff)),
        fingerprint: combinedOf(list.map((p) => p.diff)).fingerprint,
        unpushedCommit: false,
      },
    };
  },
  async commitAndPush(c, message) {
    const list = await applied(c);
    if (list.length === 0)
      return {
        ok: false,
        failure: {
          code: "nothing_to_commit",
          message: "There is nothing to commit.",
        },
      };
    const at = clockNow();
    const files = combinedOf(list.map((p) => p.diff)).files.map((f) => ({
      path: f.path,
      source: f.source,
    }));
    const commitOid = createHash("sha1")
      .update(message + list.map((p) => p.id).join())
      .digest("hex");
    const base = {
      nodeId: c.nodeId,
      owner: c.ref.owner,
      repo: c.ref.repo,
      number: c.ref.number,
      commitOid,
      branch: c.target.headRefName,
      message,
      files,
      proposalIds: list.map((p) => p.id),
    };
    if (message.includes("REJECT")) {
      await insertPush(
        c.db,
        { ...base, outcome: "failed", failureReason: "push_branch_moved" },
        at,
      );
      return {
        ok: false,
        failure: { code: "ai", failure: fail("push_branch_moved") },
      };
    }
    const push = await insertPush(
      c.db,
      { ...base, pushedOid: commitOid, outcome: "pushed" },
      at,
    );
    for (const p of list)
      await transition(c.db, p.id, "pushed", { pushId: push.id }, at);
    await recordActivity(c.db, {
      kind: "commit_pushed",
      owner: c.ref.owner,
      repo: c.ref.repo,
      number: c.ref.number,
      what: `Pushed one commit to ${base.branch}`,
      where: `${c.ref.owner}/${c.ref.repo}#${c.ref.number}`,
      source: `proposals ${base.proposalIds.join(", ")}`,
      detail: { commitOid, branch: base.branch },
      at,
    });
    return {
      ok: true,
      push,
      commitOid,
      commitUrl: `https://github.com/${c.ref.owner}/${c.ref.repo}/commit/${commitOid}`,
      branch: base.branch,
      pullReminder: c.target.headRefName.includes("reminder"),
      proposalIds: base.proposalIds,
    };
  },
  async quickCheck(c) {
    const text = await readQuickCheck(c.ref.owner, c.ref.repo);
    if (text === null)
      return {
        ok: false,
        reason: "not_configured",
        message: "No quick check is set for this repository.",
      };
    const failing = text.includes("fail");
    const fingerprint = (await combinedNow(c)).fingerprint;
    const at = clockNow();
    const values = {
      status: failing ? "failed" : "passed",
      outputTail: failing
        ? "1 problem found (canned output)"
        : "all checks passed (canned output)",
      exitCode: failing ? 1 : 0,
      durationMs: 420,
      fingerprint,
      ranAt: at,
    };
    await c.db
      .insert(resolveQuickChecks)
      .values({ nodeId: c.nodeId, ...values })
      .onConflictDoUpdate({ target: resolveQuickChecks.nodeId, set: values });
    return {
      ok: true,
      view: {
        configured: true,
        status: values.status as "passed" | "failed",
        outputTail: values.outputTail,
        durationMs: values.durationMs,
        ranAt: at.toISOString(),
        outOfDate: false,
        running: false,
      },
    };
  },
  async quickCheckView(c, configured) {
    const [row] = await c.db
      .select()
      .from(resolveQuickChecks)
      .where(eq(resolveQuickChecks.nodeId, c.nodeId));
    if (!row)
      return {
        configured,
        status: null,
        outputTail: "",
        durationMs: 0,
        ranAt: null,
        outOfDate: false,
        running: false,
      };
    return {
      configured,
      status: row.status as "passed" | "failed" | "timed_out",
      outputTail: row.outputTail,
      durationMs: row.durationMs,
      ranAt: row.ranAt.toISOString(),
      outOfDate: row.fingerprint !== (await combinedNow(c)).fingerprint,
      running: false,
    };
  },
  async openInVsCode(c) {
    if (c.ref.repo.includes("noeditor"))
      return { ok: false, path: "/fixture/worktree" };
    return { ok: true };
  },
  async discard(c, confirmLoss) {
    const list = await applied(c);
    if (list.length > 0 && !confirmLoss)
      return {
        ok: false,
        code: "has_changes",
        message: "The worktree holds changes that are not pushed.",
      };
    for (const p of list)
      await transition(c.db, p.id, "approved", { applyError: null });
    return { ok: true };
  },
  async refresh() {
    return { ok: true };
  },
  async pullReminder(_c, branch) {
    return branch.includes("reminder");
  },
};
