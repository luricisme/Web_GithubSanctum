import type { TimelineEntry } from "@/lib/pr/schema";
import { DoneToggle } from "./DoneToggle";
import { Markdown } from "./Markdown";
import { TimeStamp } from "./TimeStamp";
import { GithubLink, TimelineItem, TRUNCATED_BODY } from "./TimelineItem";

type Comment = Extract<TimelineEntry, { kind: "comment" }>;

export function TimelineComment({
  entry,
  now,
  isNew = false,
}: {
  entry: Comment;
  now: Date;
  isNew?: boolean;
}) {
  return (
    <TimelineItem
      kind="comment"
      author={entry.author}
      itemId={entry.id}
      isNew={isNew}
      meta={
        <>
          <TimeStamp iso={entry.createdAt} now={now} />
          <GithubLink href={entry.url}>Open on GitHub</GithubLink>
          <DoneToggle itemId={entry.id} />
        </>
      }
    >
      <Markdown source={entry.body} />
      {entry.bodyTruncated ? (
        <p className="text-xs text-muted">{TRUNCATED_BODY}</p>
      ) : null}
    </TimelineItem>
  );
}
