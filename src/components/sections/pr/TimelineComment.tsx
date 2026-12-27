import type { TimelineEntry } from "@/lib/pr/schema";
import { ProposalSlot } from "../resolve/ProposalBox";
import { TargetCheckbox } from "../resolve/TargetCheckbox";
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
          <TargetCheckbox
            refKey={`comment:${entry.id}`}
            label={`the comment by ${entry.author}`}
          />
        </>
      }
    >
      <Markdown source={entry.body} />
      {entry.bodyTruncated ? (
        <p className="text-xs text-muted">{TRUNCATED_BODY}</p>
      ) : null}
      <ProposalSlot refKey={`comment:${entry.id}`} />
    </TimelineItem>
  );
}
