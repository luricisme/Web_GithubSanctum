import { and, eq, inArray } from "drizzle-orm";
import type { PromptTarget } from "@/lib/resolve/prompt";
import { makeRef } from "@/lib/resolve/schema";
import { draftComments, reviewDrafts } from "@/server/db/schema";
import { recordFindingOutcome } from "@/server/activity/record";
import type { Db, ProposalRow } from "./store";

// Self-review findings as targets of a fix run, and what becomes of a finding whose fix was pushed (feature 009,
// US5). Only the AI findings of MY OWN draft (mode `self`) that are still active can be fixed: not a review of
// someone else's PR, not a deleted or dismissed finding, not a comment I wrote.

export async function readFindingTargets(
  db: Db,
  nodeId: string,
  ids: number[],
): Promise<Map<string, PromptTarget>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({
      id: draftComments.id,
      path: draftComments.path,
      line: draftComments.line,
      severity: draftComments.severity,
      ruleTitle: draftComments.ruleTitle,
      explanation: draftComments.explanation,
      body: draftComments.body,
    })
    .from(draftComments)
    .innerJoin(reviewDrafts, eq(reviewDrafts.nodeId, draftComments.nodeId))
    .where(
      and(
        eq(draftComments.nodeId, nodeId),
        inArray(draftComments.id, ids),
        eq(draftComments.state, "active"),
        eq(draftComments.source, "ai"),
        eq(reviewDrafts.mode, "self"),
      ),
    );
  return new Map(
    rows.map((row) => {
      const ref = makeRef("finding", row.id);
      const head = [
        row.severity ? `Severity: ${row.severity}` : null,
        row.ruleTitle ? `Rule: ${row.ruleTitle}` : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return [
        ref,
        {
          ref,
          kind: "finding" as const,
          path: row.path,
          line: row.line,
          outdated: false,
          comments: [
            {
              author: "self-review",
              body: `${head ? `${head}\n` : ""}${row.explanation}\n\nDraft comment: ${row.body}`,
            },
          ],
        },
      ];
    }),
  );
}

/** Records `fixed` for each finding whose proposal went out in a pushed commit. No comment text is kept. */
export async function markFindingsFixed(
  db: Db,
  proposals: Pick<ProposalRow, "ref" | "targetKind">[],
  ref: { owner: string; repo: string; number: number },
  commitOid: string,
): Promise<void> {
  const ids = proposals
    .filter((p) => p.targetKind === "finding")
    .map((p) => Number(p.ref.slice("finding:".length)))
    .filter((n) => Number.isInteger(n));
  if (ids.length === 0) return;
  const rows = await db
    .select()
    .from(draftComments)
    .where(inArray(draftComments.id, ids));
  for (const row of rows)
    await recordFindingOutcome(db, {
      commentId: row.id,
      owner: ref.owner,
      repo: ref.repo,
      number: ref.number,
      ruleTitle: row.ruleTitle,
      ruleSetName: row.ruleSetName,
      severity: row.severity,
      outcome: "fixed",
      reason: `commit ${commitOid.slice(0, 7)}`,
      edited: row.edited,
    });
}
