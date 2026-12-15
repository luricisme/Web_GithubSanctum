import { Avatar } from "@/components/ui/avatar";
import type { ThreadComment as ThreadCommentData } from "@/lib/pr/schema";
import { visibleEscapes } from "@/lib/pr/text";
import { Markdown } from "./Markdown";
import { NewMarker } from "./NewMarker";
import { TimeStamp } from "./TimeStamp";
import { GithubLink } from "./TimelineItem";

// One comment of a review thread: author, time and the body as safe Markdown. A suggestion in it
// shows the lines it would replace, taken from the thread's diff hunk.
export function ThreadComment({
  comment,
  now,
  isNew = false,
  diffHunk,
  replaces,
}: {
  comment: ThreadCommentData;
  now: Date;
  isNew?: boolean;
  diffHunk: string;
  replaces: number;
}) {
  return (
    <li className="m-0 list-none py-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Avatar login={comment.author} />
          <span className="font-medium break-all text-ink">
            {visibleEscapes(comment.author)}
          </span>
        </span>
        {isNew ? <NewMarker /> : null}
        <TimeStamp iso={comment.createdAt} now={now} />
        <GithubLink href={comment.url}>Open on GitHub</GithubLink>
      </div>
      <Markdown source={comment.body} diffHunk={diffHunk} replaces={replaces} />
    </li>
  );
}
