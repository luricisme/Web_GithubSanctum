import { threadState, type ReviewThread } from "@/lib/pr/schema";
import { CURRENT_RING, threadDomId } from "@/lib/pr/dom";
import { excerpt, visibleEscapes } from "@/lib/pr/text";
import { cn } from "@/lib/utils";
import { ProposalSlot } from "../resolve/ProposalBox";
import { TargetCheckbox } from "../resolve/TargetCheckbox";
import { ThreadComment } from "./ThreadComment";
import { ThreadState } from "./ThreadState";

const NO_NEW_IDS: ReadonlySet<string> = new Set();

// A review thread under its line (or at the end of its file). A resolved thread is one summary
// line that opens on demand; an outdated one shows the code it was written against above its
// comments. The id lets the thread panel jump here (US3); `idPrefix` tells apart the second copy
// that the narrow split fallback renders.
export function ThreadBox({
  thread,
  now,
  idPrefix = "",
  newIds = NO_NEW_IDS,
  bare = false,
}: {
  thread: ReviewThread;
  now: Date;
  idPrefix?: string;
  // Inside a margin note, whose card is already drawn around it (NoteShell): no frame of its own.
  bare?: boolean;
  // Comments that came after my previous visit, from somebody else.
  newIds?: ReadonlySet<string>;
}) {
  const replaces =
    thread.startLine !== null && thread.line !== null
      ? Math.max(1, thread.line - thread.startLine + 1)
      : 1;
  const missing = thread.commentsTotal - thread.comments.length;
  const head = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <ThreadState thread={thread} />
      {thread.isResolved && thread.resolvedBy ? (
        <span className="text-xs text-muted">
          Resolved by {visibleEscapes(thread.resolvedBy)}
        </span>
      ) : null}
      {/* Feature 009: tick it for Resolve with AI. Not on a resolved thread, nor on the second copy of the
          narrow split fallback (its idPrefix), so a thread has one checkbox and one proposal. */}
      {!thread.isResolved && idPrefix === "" ? (
        <TargetCheckbox
          refKey={`thread:${thread.id}`}
          label={`the thread on ${visibleEscapes(thread.path)}`}
        />
      ) : null}
    </span>
  );
  const body = (
    <>
      {thread.isOutdated ? (
        <div className="mt-2">
          <p className="m-0 text-xs text-muted">
            The code this thread was written against:
          </p>
          <pre
            tabIndex={0}
            className="m-0 max-h-48 max-w-full overflow-auto bg-paper-2 p-2 font-mono text-xs"
          >
            {thread.diffHunk}
          </pre>
        </div>
      ) : null}
      <ol className="m-0 list-none p-0">
        {thread.comments.map((comment) => (
          <ThreadComment
            key={comment.id}
            comment={comment}
            now={now}
            isNew={newIds.has(comment.id)}
            diffHunk={thread.diffHunk}
            replaces={replaces}
          />
        ))}
      </ol>
      {missing > 0 ? (
        <p className="m-0 text-xs text-muted">
          {missing} more {missing === 1 ? "comment" : "comments"} on GitHub
        </p>
      ) : null}
      {idPrefix === "" ? <ProposalSlot refKey={`thread:${thread.id}`} /> : null}
    </>
  );
  const shared = {
    id: threadDomId(thread.id, idPrefix),
    "data-thread-id": thread.id,
    "data-thread-state": threadState(thread),
    tabIndex: -1,
    className: cn(
      `scroll-mt-16 ${CURRENT_RING}`,
      "w-full text-sm",
      !bare &&
        "my-1 max-w-prose rounded-card bw-hair border-rule bg-paper-3 p-3 shadow-soft",
    ),
  };
  if (thread.isResolved) {
    return (
      <details {...shared}>
        <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
          {head}
          <span className="min-w-0 text-xs break-words text-muted">
            {excerpt(thread.comments[0]?.body ?? "", 80)}
          </span>
        </summary>
        {body}
      </details>
    );
  }
  return (
    <div {...shared}>
      <div>{head}</div>
      {body}
    </div>
  );
}
