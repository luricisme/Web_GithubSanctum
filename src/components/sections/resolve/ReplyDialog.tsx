"use client";

import { useEffect, useId, useState } from "react";
import {
  prepareReplies,
  saveReplyDraft,
  sendReplies,
} from "@/app/pr/resolve-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  messageFor,
  type ReplyView,
  type ResolveActionCode,
} from "@/lib/resolve/actions";
import { StatusNote } from "../setup/StatusNote";
import { useResolve } from "./ResolveProvider";

// The reply step (spec FR-018 to FR-022). Each handled comment has a drafted reply I can edit, a tick to resolve
// its thread too, and a way to leave it out. "Review and send" then lists the final text of every reply and
// every thread that will be resolved; only after that is anything posted. A reply that fails stays a draft with
// its reason and can be sent again; one that was posted is never posted twice.

const KNOWN = new Set<string>([
  "access_denied",
  "rate_limited",
  "pr_not_found",
  "review_rejected",
  "outcome_unknown",
  "network",
  "github_unavailable",
  "token_rejected",
  "sso_required",
]);
const errorText = (code: string | null) =>
  code === null
    ? ""
    : KNOWN.has(code)
      ? messageFor(code as ResolveActionCode)
      : messageFor("unknown");

const where = (r: ReplyView) =>
  r.targetKind === "general"
    ? "General comment"
    : `Thread${r.path ? ` on ${r.path}${r.line ? `:${r.line}` : ""}` : ""}`;

const sendable = (r: ReplyView) =>
  r.state === "draft" || r.state === "failed" || r.state === "skipped";

export function ReplyDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ctx = useResolve();
  const id = useId();
  const [loaded, setLoaded] = useState<ReplyView[] | null>(null);
  const [edits, setEdits] = useState<Record<number, Partial<ReplyView>>>({});
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const owner = ctx?.pr.owner;
  const repo = ctx?.pr.repo;
  const number = ctx?.pr.number;

  useEffect(() => {
    if (
      !open ||
      owner === undefined ||
      repo === undefined ||
      number === undefined
    )
      return;
    let live = true;
    void prepareReplies({ owner, repo, number }).then((result) => {
      if (!live) return;
      if (!result.ok) {
        setLoaded([]);
        return setError(result.message);
      }
      setLoaded(result.replies);
      setEdits({});
      setSkipped(
        new Set(
          result.replies.filter((r) => r.state === "skipped").map((r) => r.id),
        ),
      );
    });
    return () => {
      live = false;
      // Closed again: the next opening drafts and reads afresh.
      setLoaded(null);
      setStep("edit");
      setError(null);
    };
  }, [open, owner, repo, number]);

  if (!ctx) return null;
  const pr = { owner: ctx.pr.owner, repo: ctx.pr.repo, number: ctx.pr.number };
  const loading = open && loaded === null;
  // What the person typed sits over what the server sent until it is saved or sent.
  const rows = (loaded ?? []).map((r) => ({ ...r, ...edits[r.id] }));
  const update = (idOf: number, patch: Partial<ReplyView>) =>
    setEdits((current) => ({
      ...current,
      [idOf]: { ...current[idOf], ...patch },
    }));
  const toSend = rows.filter((r) => sendable(r) && !skipped.has(r.id));
  const resolves = toSend.filter(
    (r) => r.alsoResolve && r.targetKind === "thread",
  );
  const pendingResolve = rows.filter(
    (r) => r.state === "sent" && ["pending", "failed"].includes(r.resolveState),
  );

  const saveAll = async () => {
    for (const row of rows.filter(
      (r) => sendable(r) || r.state === "skipped",
    )) {
      const result = await saveReplyDraft({
        replyId: row.id,
        body: row.body,
        alsoResolve: row.alsoResolve,
        skip: skipped.has(row.id),
      });
      if (!result.ok) {
        setError(result.message);
        return false;
      }
    }
    return true;
  };

  const review = async () => {
    setError(null);
    if (await saveAll()) setStep("confirm");
  };

  const send = async () => {
    setSending(true);
    setError(null);
    const result = await sendReplies({
      ...pr,
      replyIds: [...toSend, ...pendingResolve].map((r) => r.id),
    });
    setSending(false);
    if (!result.ok) return setError(result.message);
    setLoaded(result.replies);
    setEdits({});
    setStep("edit");
    await ctx.reload();
    ctx.refreshPage(); // the threads I resolved show as resolved
    const failed = result.results.filter((r) => r.state !== "sent" || r.error);
    ctx.announce(
      failed.length === 0
        ? "Replies sent."
        : `${failed.length} could not be sent; they stay as drafts.`,
    );
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent
        data-testid="reply-dialog"
        closeLabel="Close the replies"
        className="max-h-[90vh] overflow-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>
            {step === "confirm"
              ? "Send these replies?"
              : "Reply to the reviewers"}
          </DialogTitle>
          <DialogDescription>
            {step === "confirm"
              ? "This is exactly what will be posted on GitHub."
              : "Edit each reply, choose whether to resolve its thread too, then review and send."}
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="m-0 text-sm text-muted" role="status">
            Drafting the replies…
          </p>
        ) : null}
        {!loading && rows.length === 0 && !error ? (
          <p className="m-0 text-sm text-muted">
            There is nothing to reply to yet. Replies are drafted for comments
            you handled, after their push.
          </p>
        ) : null}

        {step === "edit" ? (
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-col gap-1"
                data-testid="reply-row"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold">{where(row)}</span>
                  {row.noChange ? (
                    <Badge variant="outline">No change made</Badge>
                  ) : null}
                  {row.state === "sent" ? (
                    <Badge variant="ci-passing">Sent</Badge>
                  ) : null}
                  {row.state === "failed" ? (
                    <Badge variant="ci-failing">Not sent</Badge>
                  ) : null}
                  {row.state === "sending" ? (
                    <Badge variant="outline">Not known</Badge>
                  ) : null}
                  {row.resolveState === "done" ? (
                    <Badge variant="ci-passing">Resolved</Badge>
                  ) : null}
                  {row.resolveState === "skipped" ? (
                    <span className="text-xs text-muted">Already resolved</span>
                  ) : null}
                  {row.resolveState === "failed" ? (
                    <Badge variant="ci-failing">Not resolved</Badge>
                  ) : null}
                </div>
                <Label htmlFor={`${id}-b-${row.id}`} className="sr-only">
                  Reply for {where(row)}
                </Label>
                <Textarea
                  id={`${id}-b-${row.id}`}
                  value={row.body}
                  rows={4}
                  disabled={!sendable(row) || sending}
                  onChange={(event) =>
                    update(row.id, { body: event.target.value })
                  }
                />
                {row.error ? (
                  <StatusNote kind="error">{errorText(row.error)}</StatusNote>
                ) : null}
                {row.state === "sending" ? (
                  <StatusNote kind="info">
                    It is not known whether GitHub took this reply. It is
                    checked before anything is sent again.
                  </StatusNote>
                ) : null}
                {sendable(row) ? (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    {row.targetKind === "thread" ? (
                      <span className="inline-flex items-center gap-2">
                        <Checkbox
                          id={`${id}-r-${row.id}`}
                          checked={row.alsoResolve}
                          disabled={sending}
                          onCheckedChange={(checked) =>
                            update(row.id, { alsoResolve: checked === true })
                          }
                        />
                        <Label
                          htmlFor={`${id}-r-${row.id}`}
                          className="text-sm"
                        >
                          Also resolve this thread
                        </Label>
                      </span>
                    ) : null}
                    <span className="inline-flex items-center gap-2">
                      <Checkbox
                        id={`${id}-s-${row.id}`}
                        checked={skipped.has(row.id)}
                        disabled={sending}
                        onCheckedChange={(checked) =>
                          setSkipped((current) => {
                            const next = new Set(current);
                            if (checked === true) next.add(row.id);
                            else next.delete(row.id);
                            return next;
                          })
                        }
                      />
                      <Label htmlFor={`${id}-s-${row.id}`} className="text-sm">
                        Do not send a reply
                      </Label>
                    </span>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-3" data-testid="reply-confirm">
            <p className="m-0 text-sm text-ink">
              {toSend.length} repl{toSend.length === 1 ? "y" : "ies"} will be
              posted and {resolves.length} thread
              {resolves.length === 1 ? "" : "s"} resolved.
            </p>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {toSend.map((row) => (
                <li
                  key={row.id}
                  className="rounded-control bw-hair border-rule bg-paper-2 p-2"
                >
                  <p className="m-0 text-xs font-bold text-ink-2">
                    {where(row)}
                    {row.alsoResolve && row.targetKind === "thread"
                      ? " · will be resolved"
                      : ""}
                  </p>
                  <p className="m-0 mt-1 text-sm break-words whitespace-pre-wrap text-ink">
                    {row.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}
        {error ? <StatusNote kind="error">{error}</StatusNote> : null}
        <DialogFooter>
          {step === "confirm" ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={sending}
                onClick={() => setStep("edit")}
              >
                Back
              </Button>
              <Button
                type="button"
                data-testid="reply-send"
                disabled={
                  sending || toSend.length + pendingResolve.length === 0
                }
                onClick={send}
              >
                {sending ? "Sending…" : "Send now"}
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Close
              </Button>
              <Button
                type="button"
                data-testid="reply-review"
                disabled={
                  loading ||
                  sending ||
                  toSend.length + pendingResolve.length === 0
                }
                onClick={review}
              >
                Review and send
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
