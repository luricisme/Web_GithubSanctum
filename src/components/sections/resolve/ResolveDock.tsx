"use client";

import { useState } from "react";
import {
  applyApproved,
  backToProposals,
  discardResolveWorktree,
  getCombinedDiff,
  refreshForNewHead,
} from "@/app/pr/resolve-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { CombinedFileView } from "@/lib/resolve/actions";
import { StatusNote } from "../setup/StatusNote";
import { CombinedDiff } from "./CombinedDiff";
import { CommitDialog } from "./CommitDialog";
import { QuickCheckPanel } from "./QuickCheckPanel";
import { ReplyDialog } from "./ReplyDialog";
import { useResolve } from "./ResolveProvider";

// The rest of the flow once there are proposals (spec FR-009 to FR-017, FR-025, FR-026): apply what I approved,
// look at everything the commit would contain, run the quick check if I want, commit and push once, then reply.
// Every step that changes git or GitHub opens a confirm that shows the exact content first. The worktree
// buttons (Open in VS Code, Discard) are here too.
export function ResolveDock() {
  const ctx = useResolve();
  const [files, setFiles] = useState<CombinedFileView[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [commitOpen, setCommitOpen] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  if (!ctx?.panel || !ctx.active) return null;
  const { panel } = ctx;
  const pr = { owner: ctx.pr.owner, repo: ctx.pr.repo, number: ctx.pr.number };
  const live = panel.proposals;
  const count = (state: string) => live.filter((p) => p.state === state).length;
  const approved = live.filter((p) => p.state === "approved" && !p.noChange);
  const applied = count("applied");
  const noChangeApproved = live.filter(
    (p) => p.state === "approved" && p.noChange,
  );
  const handChanges = panel.worktree === "changed" && applied === 0;
  const hasAnything =
    live.length > 0 ||
    panel.push !== null ||
    panel.replies.length > 0 ||
    panel.worktree !== "none";
  if (!hasAnything) return null;
  const locked = ctx.running || busy !== null;

  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    setNote(null);
    try {
      await work();
    } finally {
      setBusy(null);
    }
  };

  const apply = () =>
    run("apply", async () => {
      const result = await applyApproved(pr);
      if (!result.ok) return setError(result.message);
      ctx.setProposals(result.proposals);
      setFiles(result.files);
      const failed = result.results.filter((r) => !r.ok).length;
      if (failed > 0)
        setNote(
          `${failed} proposal${failed === 1 ? "" : "s"} did not apply and ${failed === 1 ? "was" : "were"} left out. Edit or reject ${failed === 1 ? "it" : "them"}.`,
        );
      await ctx.reload();
      ctx.announce("Approved proposals applied to the worktree.");
    });

  const back = () =>
    run("back", async () => {
      const result = await backToProposals(pr);
      if (!result.ok) return setError(result.message);
      ctx.setProposals(result.proposals);
      setFiles(result.files);
      const stuck = result.results.filter((r) => !r.ok).length;
      if (stuck > 0)
        setNote(
          `${stuck} proposal${stuck === 1 ? "" : "s"} could not be taken out because the same lines were changed by hand.`,
        );
      await ctx.reload();
      ctx.announce("Back to proposals.");
    });

  const refresh = () =>
    run("refresh", async () => {
      const result = await refreshForNewHead(pr);
      if (!result.ok) return setError(result.message);
      await ctx.reload();
      setNote(
        "The worktree is at the new head. Ask again for the comments that are out of date.",
      );
    });

  const discard = (confirmLoss: boolean) =>
    run("discard", async () => {
      const result = await discardResolveWorktree({ ...pr, confirmLoss });
      if (!result.ok) {
        if (result.code === "has_changes") {
          setDiscardOpen(true);
          return;
        }
        setDiscardOpen(false);
        return setError(result.message);
      }
      setDiscardOpen(false);
      setFiles(null);
      await ctx.reload();
      ctx.announce("The worktree was removed.");
    });

  const showDiff = () =>
    run("diff", async () => {
      const result = await getCombinedDiff(pr);
      if (!result.ok) return setError(result.message);
      setFiles(result.files);
    });

  const canCommit = applied > 0 || handChanges;
  const unsentReplies = panel.replies.filter(
    (r) =>
      ["draft", "failed", "sending"].includes(r.state) ||
      ["pending", "failed"].includes(r.resolveState),
  ).length;
  const replyReady =
    panel.push !== null ||
    noChangeApproved.length > 0 ||
    panel.replies.length > 0;

  return (
    <section
      aria-label="Apply, commit and reply"
      data-testid="resolve-dock"
      className="flex flex-col gap-3 rounded-card bw-hair border-rule bg-paper p-3 shadow-soft"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-base font-bold">Apply, commit and reply</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {approved.length + noChangeApproved.length} approved
          </Badge>
          {applied > 0 ? (
            <Badge variant="outline">{applied} applied</Badge>
          ) : null}
          {panel.worktree !== "none" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={locked}
              onClick={() => discard(false)}
            >
              Discard worktree
            </Button>
          ) : null}
        </div>
      </div>

      {panel.stale ? (
        <StatusNote kind="info">
          The pull request changed on GitHub after these proposals were made.
          They cannot be applied or pushed.{" "}
          <Button
            type="button"
            size="xs"
            variant="outline"
            disabled={locked}
            onClick={refresh}
          >
            Refresh to the new head
          </Button>
        </StatusNote>
      ) : null}
      {handChanges ? (
        <StatusNote kind="info">
          The worktree has changes made by hand. They go in the same commit, and
          a new run needs them pushed or discarded first.
        </StatusNote>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          data-testid="resolve-apply"
          disabled={locked || approved.length === 0 || panel.stale}
          onClick={apply}
        >
          {busy === "apply" ? "Applying…" : "Apply approved"}
        </Button>
        {applied > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="resolve-back"
            disabled={locked}
            onClick={back}
          >
            Back to proposals
          </Button>
        ) : null}
        {(applied > 0 || handChanges) && files === null ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={locked}
            onClick={showDiff}
          >
            Show the combined diff
          </Button>
        ) : null}
        <Button
          type="button"
          size="sm"
          data-testid="resolve-commit"
          disabled={locked || !canCommit || panel.stale}
          onClick={() => setCommitOpen(true)}
        >
          Commit and push
        </Button>
        {replyReady ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="resolve-replies"
            disabled={locked}
            onClick={() => setReplyOpen(true)}
          >
            Reply to reviewers{unsentReplies > 0 ? ` (${unsentReplies})` : ""}
          </Button>
        ) : null}
      </div>
      {approved.length === 0 &&
      applied === 0 &&
      !handChanges &&
      live.length > 0 ? (
        <p className="m-0 text-xs text-muted">
          Approve a proposal above to apply it. A comment that needs no code
          change goes straight to the replies.
        </p>
      ) : null}

      {note ? <StatusNote kind="info">{note}</StatusNote> : null}
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}

      {files !== null && (applied > 0 || handChanges || files.length > 0) ? (
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-bold">
            What the commit would contain
          </h3>
          <CombinedDiff files={files} />
        </div>
      ) : null}

      <QuickCheckPanel />

      {panel.push ? (
        <div
          className="flex flex-col gap-1"
          role="status"
          data-testid="push-result"
        >
          <p className="m-0 text-sm text-ink">
            Last push: one commit on{" "}
            <code className="font-mono">{panel.push.branch}</code>,{" "}
            <a
              className="font-mono text-accent underline hover:text-ink"
              href={panel.push.commitUrl}
              target="_blank"
              rel="noreferrer"
            >
              {panel.push.commitOid.slice(0, 7)}
            </a>
            .
          </p>
          {panel.push.pullReminder ? (
            <StatusNote kind="info">
              Your own checkout has this branch checked out. Pull before you go
              on there; the app did not change it.
            </StatusNote>
          ) : null}
        </div>
      ) : null}

      <CommitDialog open={commitOpen} onOpenChange={setCommitOpen} />
      <ReplyDialog open={replyOpen} onOpenChange={setReplyOpen} />

      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent
          closeLabel="Keep the worktree"
          data-testid="discard-dialog"
        >
          <DialogHeader>
            <DialogTitle>Discard the worktree?</DialogTitle>
            <DialogDescription>
              It holds changes that are not pushed: applied proposals and
              anything you changed by hand. They are lost when it is removed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDiscardOpen(false)}
            >
              Keep it
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy !== null}
              onClick={() => discard(true)}
            >
              Discard and lose the changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
