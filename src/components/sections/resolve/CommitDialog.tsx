"use client";

import { useEffect, useId, useState } from "react";
import { commitAndPush, prepareCommit } from "@/app/pr/resolve-actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { CommitPreviewView, PushView } from "@/lib/resolve/actions";
import { MAX_COMMIT_MESSAGE } from "@/lib/resolve/schema";
import { StatusNote } from "../setup/StatusNote";
import { CombinedDiff } from "./CombinedDiff";
import { useResolve } from "./ResolveProvider";

// The Commit and push confirm (spec FR-013 to FR-017): the drafted message (editable), the repository and the
// branch it goes to, and every file with its diff. Nothing is committed until Confirm, and the push is a normal
// one to the pull request's own branch, never forced. When it fails the commit stays in the worktree.
type Phase =
  | { kind: "loading" }
  | { kind: "ready"; preview: CommitPreviewView }
  | { kind: "failed"; message: string }
  | { kind: "done"; push: PushView };

export function CommitDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ctx = useResolve();
  const id = useId();
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reread, setReread] = useState(0);
  const owner = ctx?.pr.owner;
  const repo = ctx?.pr.repo;
  const number = ctx?.pr.number;

  // Read what the commit would contain each time the dialog opens.
  useEffect(() => {
    if (
      !open ||
      owner === undefined ||
      repo === undefined ||
      number === undefined
    )
      return;
    let live = true;
    void prepareCommit({ owner, repo, number }).then((result) => {
      if (!live) return;
      if (!result.ok)
        return setPhase({ kind: "failed", message: result.message });
      // A re-read keeps the message I already edited.
      setMessage((current) => current || result.preview.message);
      setPhase({ kind: "ready", preview: result.preview });
    });
    return () => {
      live = false;
      // Closed again: the next opening reads the worktree afresh.
      setPhase({ kind: "loading" });
      setError(null);
      setMessage("");
    };
  }, [open, owner, repo, number]);

  // The worktree moved under the preview: show what is there now, with my message and the reason.
  useEffect(() => {
    if (
      reread === 0 ||
      owner === undefined ||
      repo === undefined ||
      number === undefined
    )
      return;
    void prepareCommit({ owner, repo, number }).then((result) =>
      setPhase(
        result.ok
          ? { kind: "ready", preview: result.preview }
          : { kind: "failed", message: result.message },
      ),
    );
  }, [reread, owner, repo, number]);

  if (!ctx) return null;
  const pr = { owner: ctx.pr.owner, repo: ctx.pr.repo, number: ctx.pr.number };

  const confirm = async () => {
    if (phase.kind !== "ready") return;
    setSending(true);
    setError(null);
    const result = await commitAndPush({
      ...pr,
      message,
      fingerprint: phase.preview.fingerprint,
    });
    setSending(false);
    if (!result.ok) {
      setError(result.message);
      if (result.code === "preview_changed") setReread((n) => n + 1);
      await ctx.reload(); // a failed push may still have left a commit
      return;
    }
    ctx.setProposals(result.proposals);
    await ctx.reload();
    ctx.announce("Committed and pushed.");
    setPhase({ kind: "done", push: result.push });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent
        data-testid="commit-dialog"
        closeLabel="Close without committing"
        className="max-h-[90vh] overflow-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>Commit and push</DialogTitle>
          <DialogDescription>
            One commit with everything below, pushed to the pull request&apos;s
            own branch. Nothing is forced.
          </DialogDescription>
        </DialogHeader>
        {phase.kind === "loading" ? (
          <p className="m-0 text-sm text-muted" role="status">
            Reading what the commit would contain…
          </p>
        ) : null}
        {phase.kind === "failed" ? (
          <StatusNote kind="error">{phase.message}</StatusNote>
        ) : null}
        {phase.kind === "ready" ? (
          <div className="flex flex-col gap-3">
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Repository</dt>
              <dd className="m-0 font-mono">{phase.preview.repo}</dd>
              <dt className="text-muted">Pushed to branch</dt>
              <dd className="m-0 font-mono" data-testid="commit-branch">
                {phase.preview.branch}
              </dd>
              <dt className="text-muted">Files</dt>
              <dd className="m-0">{phase.preview.files.length}</dd>
            </dl>
            {phase.preview.unpushedCommit ? (
              <StatusNote kind="info">
                A commit from an earlier try is waiting to be pushed. It is
                pushed as it is; no second commit is made.
              </StatusNote>
            ) : (
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-msg`}>Commit message</Label>
                <Textarea
                  id={`${id}-msg`}
                  value={message}
                  rows={6}
                  maxLength={MAX_COMMIT_MESSAGE}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </div>
            )}
            <CombinedDiff files={phase.preview.files} />
            {error ? <StatusNote kind="error">{error}</StatusNote> : null}
          </div>
        ) : null}
        {phase.kind === "done" ? (
          <div className="flex flex-col gap-2" role="status">
            <p className="m-0 text-sm text-ink" data-testid="commit-done">
              Pushed to <code className="font-mono">{phase.push.branch}</code>{" "}
              in{" "}
              <a
                className="font-mono text-accent underline hover:text-ink"
                href={phase.push.commitUrl}
                target="_blank"
                rel="noreferrer"
              >
                {phase.push.commitOid.slice(0, 7)}
              </a>
              .
            </p>
            {phase.push.pullReminder ? (
              <StatusNote kind="info">
                Your own checkout has this branch checked out. Pull before you
                go on there; the app did not change it.
              </StatusNote>
            ) : null}
          </div>
        ) : null}
        <DialogFooter>
          {phase.kind === "done" ? (
            <Button type="button" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={sending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                data-testid="commit-confirm"
                disabled={
                  sending ||
                  phase.kind !== "ready" ||
                  (!phase.preview.unpushedCommit && message.trim() === "")
                }
                onClick={confirm}
              >
                {sending ? "Committing…" : "Commit and push"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
