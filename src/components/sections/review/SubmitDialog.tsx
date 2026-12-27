"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deleteComment,
  prepareSubmit,
  reconcileSubmit,
  setDraftFields,
  submitReview,
} from "@/app/pr/review-actions";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { visibleEscapes } from "@/lib/pr/text";
import {
  DEFAULT_VERDICT,
  MAX_SUMMARY,
  SOURCE_LABELS,
  VERDICT_LABELS,
  type Verdict,
} from "@/lib/review/limits";
import type { DraftMeta } from "@/lib/review/actions";
import type { DraftCommentView, SubmitPreview } from "@/lib/review/schema";
import { postedBody, verdictProblem } from "@/lib/review/submit-preview";
import { StatusNote } from "../setup/StatusNote";
import { useDraft } from "./DraftProvider";

// Submit review (spec US3): the confirm step. It lists every comment with the exact text GitHub will
// receive, the verdict, the summary (it can draft one), what stops the review from being sent, and says
// when a pending review on github.com will be replaced. Nothing is sent until Confirm. The PR is read
// again when this opens and once more when Confirm is pressed, so a review is never posted against a diff
// that moved; if the outcome of a send is not known, the next step is to ask GitHub, never to send twice.

const BADGE = {
  ai: "source-ai",
  mine: "source-mine",
  github_pending: "source-github",
} as const;

const BLOCKED_TEXT: Record<string, string> = {
  not_anchored: "Its line is no longer in the current diff.",
  too_long: "It is longer than GitHub allows.",
  empty: "It has no text.",
};

type Phase =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "ready"; preview: SubmitPreview; draft: DraftMeta }
  | { kind: "failed"; message: string }
  | { kind: "sending"; preview: SubmitPreview; draft: DraftMeta }
  | { kind: "waiting" }
  | { kind: "done"; url: string };

const place = (c: DraftCommentView) =>
  `${visibleEscapes(c.path)}:${c.startLine !== null && c.startLine !== c.line ? `${c.startLine}-${c.line}` : c.line}`;

export function SubmitDialog() {
  const id = useId();
  const router = useRouter();
  const { draft } = useDraft();
  const [phase, setPhase] = useState<Phase>({ kind: "closed" });
  const [verdict, setVerdict] = useState<Verdict>(DEFAULT_VERDICT);
  const [summary, setSummary] = useState("");
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const dirty = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  const open = phase.kind !== "closed";
  const waitingOnServer =
    draft?.submitState !== undefined && draft.submitState !== "idle";

  // `notice` is why the last send did not go: it is shown above the fresh preview that follows it.
  const load = useCallback(
    async (notice: string | null = null) => {
      if (!draft) return;
      setPhase({ kind: "loading" });
      setError(null);
      const result = await prepareSubmit({ nodeId: draft.nodeId });
      if (!result.ok) {
        setPhase(
          result.code === "submit_pending"
            ? { kind: "waiting" }
            : {
                kind: "failed",
                message: notice
                  ? `${notice} ${result.message}`
                  : result.message,
              },
        );
        return;
      }
      const options = result.preview.verdictOptions;
      const wanted =
        (result.draft.verdict as Verdict | null) ??
        result.preview.defaultVerdict;
      setVerdict(options.includes(wanted) ? wanted : options[0]);
      setSummary(result.draft.summary !== "" ? result.draft.summary : "");
      setVersion(result.draft.version);
      dirty.current = false;
      setError(notice);
      setPhase({ kind: "ready", preview: result.preview, draft: result.draft });
    },
    [draft],
  );

  // A submit whose outcome is not known is settled by asking GitHub; never by sending again.
  useEffect(() => {
    if (phase.kind !== "waiting" || !draft) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const result = await reconcileSubmit({ nodeId: draft.nodeId });
      if (!live) return;
      if (result.ok && result.state === "idle") {
        if (result.url) setPhase({ kind: "done", url: result.url });
        else {
          setError(
            "GitHub did not take the review, so nothing was posted. Your draft is unchanged.",
          );
          void load();
        }
        router.refresh();
        return;
      }
      timer = setTimeout(tick, 3000);
    };
    void tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [phase.kind, draft, router, load]);

  const close = async () => {
    if (dirty.current && draft && phase.kind === "ready") {
      // Keep what was typed: the verdict and the summary are saved as I go (spec FR-026).
      const saved = await setDraftFields({
        nodeId: draft.nodeId,
        verdict,
        summary,
        expectedVersion: version,
      });
      if (saved.ok) router.refresh();
    }
    setPhase({ kind: "closed" });
  };

  const confirm = async () => {
    if (phase.kind !== "ready" || !draft) return;
    const problem = verdictProblem(
      verdict,
      summary,
      phase.preview.comments.length,
    );
    if (problem) {
      setError(problem);
      return;
    }
    const { preview, draft: meta } = phase;
    setError(null);
    setPhase({ kind: "sending", preview, draft: meta });
    const result = await submitReview({
      nodeId: draft.nodeId,
      headOid: preview.headOid,
      verdict,
      summary,
      expectedVersion: version,
    });
    if (result.ok) {
      setPhase({ kind: "done", url: result.url });
      router.refresh();
      return;
    }
    if (result.code === "outcome_unknown") {
      setError(result.message);
      setPhase({ kind: "waiting" });
      return;
    }
    // Nothing was posted: read the PR again so the preview is current, and keep saying why.
    await load(result.message);
  };

  const dropComment = async (comment: DraftCommentView) => {
    await deleteComment({ id: comment.id, expectedVersion: comment.version });
    await load();
    router.refresh();
  };

  // After a send the draft becomes a record (no longer open); the dialog stays up until it is closed.
  const showTrigger = draft?.state === "open" || waitingOnServer;
  if (
    !draft ||
    draft.mode !== "review" ||
    (!showTrigger && phase.kind !== "done")
  )
    return null;

  const ready =
    phase.kind === "ready" || phase.kind === "sending" ? phase : null;
  const preview = ready?.preview ?? null;
  const sending = phase.kind === "sending";
  const blocked = preview?.blocked ?? [];
  const count = preview?.comments.length ?? 0;
  const problem = preview ? verdictProblem(verdict, summary, count) : null;

  return (
    <div>
      {showTrigger ? (
        <Button
          ref={trigger}
          type="button"
          data-testid="submit-review"
          onClick={() =>
            waitingOnServer ? setPhase({ kind: "waiting" }) : void load()
          }
        >
          Submit review
        </Button>
      ) : null}
      <Dialog
        open={open}
        onOpenChange={(next) => !next && !sending && void close()}
      >
        <DialogContent
          data-testid="submit-dialog"
          closeLabel="Close the review"
          onCloseAutoFocus={(event) => {
            // The trigger is a plain button (it loads the preview first), so focus goes back to it here.
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Submit review</DialogTitle>
            <DialogDescription>
              Nothing is sent to GitHub until you confirm below. Everything you
              see here is posted as one review.
            </DialogDescription>
          </DialogHeader>

          {phase.kind === "loading" ? (
            <p className="m-0 text-sm text-muted" role="status">
              Reading the pull request…
            </p>
          ) : null}
          {phase.kind === "failed" ? (
            <StatusNote kind="error">{phase.message}</StatusNote>
          ) : null}
          {phase.kind === "waiting" ? (
            <StatusNote kind="info">
              Waiting to learn whether GitHub accepted the review. It is checked
              again before you can send another, so a review is never posted
              twice.
            </StatusNote>
          ) : null}
          {phase.kind === "done" ? (
            <StatusNote kind="success">
              The review was posted.{" "}
              <a
                className="font-bold text-ink underline"
                href={phase.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open it on GitHub
              </a>
            </StatusNote>
          ) : null}
          {error && phase.kind !== "done" ? (
            <StatusNote kind="error">{error}</StatusNote>
          ) : null}

          {preview ? (
            <>
              {preview.stale ? (
                <StatusNote kind="info">
                  The pull request has new commits since some of these comments
                  were made, so their lines may have moved. Close this and run
                  the review again, or check each comment below.
                </StatusNote>
              ) : null}
              {preview.replacesPending ? (
                <StatusNote kind="info">
                  You have a pending review on GitHub. It will be deleted and
                  replaced by this review.
                  {preview.pendingDiffers
                    ? " It has changed since it was loaded here; what GitHub holds now is used."
                    : ""}
                </StatusNote>
              ) : null}
              {blocked.length > 0 ? (
                <div className="flex flex-col gap-1" data-testid="blocked-list">
                  <StatusNote kind="error">
                    {blocked.length}{" "}
                    {blocked.length === 1
                      ? "comment cannot"
                      : "comments cannot"}{" "}
                    be sent yet. Drop {blocked.length === 1 ? "it" : "them"} to
                    continue.
                  </StatusNote>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
                    {blocked.map((b) => {
                      const comment = preview.comments.find(
                        (c) => c.id === b.commentId,
                      );
                      if (!comment) return null;
                      return (
                        <li
                          key={b.commentId}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <span className="font-mono text-xs break-all">
                            {place(comment)}
                          </span>
                          <span className="text-muted">
                            {BLOCKED_TEXT[b.reason]}
                          </span>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => void dropComment(comment)}
                          >
                            Drop
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              <section
                aria-labelledby={`${id}-comments`}
                className="flex flex-col gap-2"
              >
                <h3
                  id={`${id}-comments`}
                  className="m-0 text-sm font-bold text-ink"
                >
                  Comments to post ({count})
                </h3>
                {count === 0 ? (
                  <p className="m-0 text-sm text-muted">
                    No line comments will be posted.
                  </p>
                ) : (
                  <ol
                    tabIndex={0}
                    aria-label="Comments to post"
                    className="m-0 flex max-h-72 list-none flex-col gap-2 overflow-auto p-0"
                  >
                    {preview.comments.map((c) => (
                      <li
                        key={c.id}
                        data-testid="submit-comment"
                        className="bw-hair border-rule p-2 text-sm"
                      >
                        <p className="m-0 flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono break-all">
                            {place(c)}
                          </span>
                          <span className="text-muted">
                            {c.side === "LEFT" ? "old side" : "new side"}
                          </span>
                          <Badge variant={BADGE[c.source]}>
                            {SOURCE_LABELS[c.source]}
                          </Badge>
                        </p>
                        <pre className="m-0 mt-1 font-sans text-sm break-words whitespace-pre-wrap text-ink">
                          {postedBody(c)}
                        </pre>
                      </li>
                    ))}
                  </ol>
                )}
                {preview.deletedCount > 0 ? (
                  <p className="m-0 text-xs text-muted">
                    {preview.deletedCount} deleted{" "}
                    {preview.deletedCount === 1 ? "comment is" : "comments are"}{" "}
                    left out.
                  </p>
                ) : null}
              </section>

              <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 border-0 p-0">
                <legend className="mb-1 p-0 text-sm font-medium text-ink">
                  Verdict
                </legend>
                {preview.verdictOptions.map((option) => (
                  <label
                    key={option}
                    className="flex items-center gap-2 text-sm text-ink"
                  >
                    <input
                      type="radio"
                      name={`${id}-verdict`}
                      value={option}
                      className="size-4 accent-accent"
                      checked={verdict === option}
                      disabled={sending}
                      onChange={() => {
                        setVerdict(option);
                        dirty.current = true;
                      }}
                    />
                    {VERDICT_LABELS[option]}
                  </label>
                ))}
              </fieldset>

              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-summary`}>Summary (optional)</Label>
                <Textarea
                  id={`${id}-summary`}
                  value={summary}
                  rows={4}
                  maxLength={MAX_SUMMARY}
                  disabled={sending}
                  onChange={(event) => {
                    setSummary(event.target.value);
                    dirty.current = true;
                  }}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={sending || preview.suggestedSummary === ""}
                    onClick={() => {
                      setSummary(preview.suggestedSummary);
                      dirty.current = true;
                    }}
                  >
                    Draft a summary
                  </Button>
                  <span className="text-xs text-muted">
                    {summary.length} of {MAX_SUMMARY} characters
                  </span>
                </div>
              </div>
              {problem ? (
                <p className="m-0 rounded-control bg-destructive-bg px-2 py-1 text-sm text-destructive">
                  {problem}
                </p>
              ) : null}
            </>
          ) : null}

          <DialogFooter>
            {phase.kind === "done" ? (
              <Button
                type="button"
                onClick={() => setPhase({ kind: "closed" })}
              >
                Close
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={sending}
                  onClick={() => void close()}
                >
                  Cancel
                </Button>
                {preview ? (
                  <Button
                    type="button"
                    data-testid="confirm-submit"
                    disabled={sending || blocked.length > 0 || problem !== null}
                    onClick={confirm}
                  >
                    {sending ? "Sending…" : "Confirm and post the review"}
                  </Button>
                ) : null}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
