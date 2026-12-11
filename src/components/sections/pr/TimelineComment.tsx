import type { TimelineEntry } from "@/lib/pr/schema";
import { Markdown } from "./Markdown";
import { TimeStamp } from "./TimeStamp";
import { GithubLink, TimelineItem, TRUNCATED_BODY } from "./TimelineItem";

type Comment = Extract<TimelineEntry, { kind: "comment" }>;

export function TimelineComment({ entry, now }: { entry: Comment; now: Date }) {
  return (
    <TimelineItem
      kind="comment"
      author={entry.author}
      meta={
        <>
          <TimeStamp iso={entry.createdAt} now={now} />
          <GithubLink href={entry.url}>Open on GitHub</GithubLink>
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
