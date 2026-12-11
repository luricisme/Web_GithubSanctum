import type { TimelineEntry } from "@/lib/pr/schema";
import { TimelineCommit } from "./TimelineCommit";
import { TimelineComment } from "./TimelineComment";
import { TimelineReview } from "./TimelineReview";

const timeOf = (entry: TimelineEntry) =>
  Date.parse(
    entry.kind === "comment"
      ? entry.createdAt
      : entry.kind === "review"
        ? entry.submittedAt
        : entry.authoredAt,
  );

// The conversation in time order: comments, review summaries and commits (contracts/pr-detail-ui.md,
// "Conversation view"). Array.prototype.sort is stable, so equal times keep GitHub's order.
export function Timeline({
  entries,
  truncated,
  now,
  newIds = new Set<string>(),
}: {
  entries: readonly TimelineEntry[];
  truncated: boolean;
  now: Date;
  // Entries that came after my previous visit, from somebody else.
  newIds?: ReadonlySet<string>;
}) {
  const ordered = [...entries].sort((a, b) => timeOf(a) - timeOf(b));
  if (ordered.length === 0) {
    return <p className="py-3 text-sm text-muted">Nothing here yet.</p>;
  }
  return (
    <>
      <ol aria-label="Timeline" className="m-0 list-none p-0">
        {ordered.map((entry) =>
          entry.kind === "comment" ? (
            <TimelineComment
              key={entry.id}
              entry={entry}
              now={now}
              isNew={newIds.has(entry.id)}
            />
          ) : entry.kind === "review" ? (
            <TimelineReview
              key={entry.id}
              entry={entry}
              now={now}
              isNew={newIds.has(entry.id)}
            />
          ) : (
            <TimelineCommit
              key={entry.id}
              entry={entry}
              now={now}
              isNew={newIds.has(entry.id)}
            />
          ),
        )}
      </ol>
      {truncated ? (
        <p className="py-3 text-xs text-muted">
          Showing the first part of the conversation. Open on GitHub for the
          rest.
        </p>
      ) : null}
    </>
  );
}
