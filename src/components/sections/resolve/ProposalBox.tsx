"use client";

import { useId, useState } from "react";
import {
  editProposalDiff,
  regenerateProposal,
  setProposalState,
} from "@/app/pr/resolve-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DIFF_CHARS, type ProposalView } from "@/lib/resolve/schema";
import { MAX_INSTRUCTION } from "@/lib/review/limits";
import { CURRENT_RING } from "@/lib/pr/dom";
import { cn } from "@/lib/utils";
import { StatusNote } from "../setup/StatusNote";
import { DiffText } from "./DiffText";
import { useResolve } from "./ResolveProvider";

// One proposal of the AI for one comment (feature 009, spec FR-006, FR-007), inside the box of that comment.
// It says it is the AI's with a label, never by colour alone, shows what would change as a diff and the draft
// reply, and offers Approve, Reject, Edit diff and Regenerate. Nothing here changes a file or sends a word:
// approving only marks it for the apply step. Buttons carry the `data-action` names of the shortcuts (a, d, u,
// e), and the box is an `article[data-comment-id]` so j and k reach it like any comment.

const STATE_LABEL: Record<ProposalView["state"], string> = {
  proposed: "Proposed",
  approved: "Approved",
  rejected: "Rejected",
  applied: "Applied to the worktree",
  apply_failed: "Does not apply",
  pushed: "Pushed",
  superseded: "Replaced",
  out_of_date: "Out of date",
};

export function ProposalBox({ proposal }: { proposal: ProposalView }) {
  const ctx = useResolve();
  const id = useId();
  const [mode, setMode] = useState<"view" | "edit" | "regenerate">("view");
  const [diff, setDiff] = useState(proposal.diff);
  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!ctx || !ctx.panel) return null;
  const { panel } = ctx;
  const state = proposal.state;
  const locked = ctx.running || busy;
  const anyApplied = panel.proposals.some((p) => p.state === "applied");
  const canDecide = [
    "proposed",
    "approved",
    "rejected",
    "apply_failed",
  ].includes(state);

  const decide = async (to: "proposed" | "approved" | "rejected") => {
    setBusy(true);
    setError(null);
    const result = await setProposalState({ proposalId: proposal.id, to });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    ctx.patchProposal(result.proposal);
    ctx.announce(
      to === "approved"
        ? "Proposal approved."
        : to === "rejected"
          ? "Proposal rejected."
          : "Proposal back to proposed.",
    );
  };

  const saveDiff = async () => {
    setBusy(true);
    setError(null);
    const result = await editProposalDiff({ proposalId: proposal.id, diff });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    ctx.patchProposal(result.proposal);
    setMode("view");
    ctx.announce("Your edited diff was saved.");
  };

  const regenerate = async () => {
    if (!panel.defaultModel && panel.models.length === 0)
      return setError("Choose a model in Setup, Models first.");
    setBusy(true);
    setError(null);
    const result = await regenerateProposal({
      proposalId: proposal.id,
      model: panel.defaultModel ?? panel.models[0].id,
      instruction: instruction.trim() === "" ? undefined : instruction,
    });
    setBusy(false);
    if (!result.ok) return setError(result.message);
    setMode("view");
    setInstruction("");
    ctx.startPolling(result.runId);
    ctx.announce("Asking Copilot again for this comment.");
  };

  const where = proposal.path
    ? `${proposal.path}${proposal.line ? ` line ${proposal.line}` : ""}`
    : "a general comment";

  return (
    <article
      id={`proposal-${proposal.id}`}
      data-comment-id={`proposal-${proposal.id}`}
      data-proposal-state={state}
      data-testid="proposal-box"
      tabIndex={-1}
      aria-label={`AI proposal for ${where}`}
      className={cn(
        `scroll-mt-16 ${CURRENT_RING}`,
        "mt-2 w-full rounded-control border-l-4 border-(--color-ai-edge) bg-(--color-ai-wash) p-2 text-sm",
      )}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant="source-ai">AI proposal</Badge>
        <Badge variant={state === "approved" ? "default" : "outline"}>
          {STATE_LABEL[state]}
        </Badge>
        {proposal.diffEdited ? (
          <span className="text-xs text-muted">Edited by you</span>
        ) : null}
        {proposal.regenOf ? (
          <span className="text-xs text-muted">Asked again</span>
        ) : null}
      </header>
      <p className="m-0 mt-1 text-base break-words whitespace-pre-wrap text-ink-2">
        {proposal.explanation}
      </p>

      {proposal.noChange ? (
        <p className="m-0 mt-2 text-sm font-bold text-ink">
          No code change proposed
        </p>
      ) : mode === "edit" ? (
        <div className="mt-2 flex flex-col gap-2">
          <Label htmlFor={`${id}-diff`}>Diff to apply</Label>
          <Textarea
            id={`${id}-diff`}
            value={diff}
            rows={10}
            maxLength={MAX_DIFF_CHARS}
            spellCheck={false}
            className="font-mono text-xs"
            onChange={(event) => setDiff(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                setMode("view");
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={saveDiff}>
              {busy ? "Checking…" : "Save diff"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDiff(proposal.diff);
                setMode("view");
              }}
            >
              Cancel
            </Button>
            <span className="text-xs text-muted">
              It is checked against the files before it is saved.
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-2">
          <DiffText
            diff={proposal.diff}
            label={`Changes proposed for ${where}`}
          />
        </div>
      )}

      {proposal.reply ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-ink-2">
            Draft reply to the reviewer
          </summary>
          <p className="m-0 mt-1 text-sm break-words whitespace-pre-wrap text-ink">
            {proposal.reply}
          </p>
        </details>
      ) : null}

      {state === "apply_failed" && proposal.applyError ? (
        <StatusNote kind="error">
          This proposal does not apply: {proposal.applyError}. Edit the diff,
          reject it or ask again.
        </StatusNote>
      ) : null}
      {state === "out_of_date" ? (
        <StatusNote kind="info">
          The pull request changed after this was made. Refresh the worktree in
          the panel above, then ask again.
        </StatusNote>
      ) : null}
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}

      {mode === "regenerate" ? (
        <div className="mt-2 flex flex-col gap-2">
          <Label htmlFor={`${id}-ins`}>Extra instructions (optional)</Label>
          <Input
            id={`${id}-ins`}
            value={instruction}
            maxLength={MAX_INSTRUCTION}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="For example: keep the public function name"
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={regenerate}
            >
              {busy ? "Starting…" : "Ask again"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setMode("view")}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {mode === "view" && (canDecide || state === "out_of_date") ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {state === "proposed" || state === "rejected" ? (
            <Button
              type="button"
              size="sm"
              data-action="approve"
              disabled={locked}
              onClick={() => decide("approved")}
            >
              Approve
            </Button>
          ) : null}
          {state === "proposed" ||
          state === "approved" ||
          state === "apply_failed" ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-action="delete"
              disabled={locked}
              onClick={() => decide("rejected")}
            >
              Reject
            </Button>
          ) : null}
          {state === "approved" ||
          state === "rejected" ||
          state === "apply_failed" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              data-action="restore"
              disabled={locked}
              onClick={() => decide("proposed")}
            >
              Undo
            </Button>
          ) : null}
          {canDecide && !proposal.noChange ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              data-action="edit"
              disabled={locked || anyApplied}
              title={anyApplied ? "Use Back to proposals first" : undefined}
              onClick={() => {
                setDiff(proposal.diff);
                setError(null);
                setMode("edit");
              }}
            >
              Edit diff
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={locked || anyApplied}
            title={anyApplied ? "Use Back to proposals first" : undefined}
            onClick={() => {
              setError(null);
              setMode("regenerate");
            }}
          >
            Regenerate
          </Button>
        </div>
      ) : null}
    </article>
  );
}

/** The proposal for one target, or the reason it got none, under that target's own box. */
export function ProposalSlot({ refKey }: { refKey: string }) {
  const ctx = useResolve();
  if (!ctx || !ctx.panel) return null;
  const proposal = ctx.proposalFor(refKey);
  if (proposal) return <ProposalBox key={proposal.id} proposal={proposal} />;
  const failed = ctx.failureFor(refKey);
  if (!failed) return null;
  return (
    <StatusNote kind="info">
      No proposal for this comment: {failed.message}
    </StatusNote>
  );
}
