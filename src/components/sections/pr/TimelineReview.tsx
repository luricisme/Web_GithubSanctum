import {
  BanIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  MessageSquareIcon,
} from "lucide-react";
import type { TimelineEntry } from "@/lib/pr/schema";
import { DoneToggle } from "./DoneToggle";
import { Markdown } from "./Markdown";
import { TimeStamp } from "./TimeStamp";
import { GithubLink, TimelineItem, TRUNCATED_BODY } from "./TimelineItem";

type Review = Extract<TimelineEntry, { kind: "review" }>;

// A verdict is a word and an icon, never colour alone.
const VERDICT = {
  approved: {
    icon: CircleCheckIcon,
    text: "Approved",
    tone: "text-review-approved",
  },
  changes_requested: {
    icon: CircleAlertIcon,
    text: "Changes requested",
    tone: "text-review-changes",
  },
  commented: { icon: MessageSquareIcon, text: "Commented", tone: "text-muted" },
  dismissed: { icon: BanIcon, text: "Dismissed", tone: "text-muted" },
} as const;

export function TimelineReview({
  entry,
  now,
  isNew = false,
}: {
  entry: Review;
  now: Date;
  isNew?: boolean;
}) {
  const { icon: Icon, text, tone } = VERDICT[entry.verdict];
  return (
    <TimelineItem
      kind="review"
      author={entry.author}
      isNew={isNew}
      itemId={entry.body.trim() !== "" ? entry.id : undefined}
      meta={
        <>
          <span
            className={`inline-flex items-center gap-1 text-xs font-bold ${tone}`}
          >
            <Icon aria-hidden="true" className="size-4" />
            <span className="sr-only">Review: </span>
            {text}
          </span>
          <TimeStamp iso={entry.submittedAt} now={now} />
          <GithubLink href={entry.url}>Open on GitHub</GithubLink>
          {entry.body.trim() !== "" ? <DoneToggle itemId={entry.id} /> : null}
        </>
      }
    >
      {entry.body.trim() !== "" ? <Markdown source={entry.body} /> : null}
      {entry.bodyTruncated ? (
        <p className="text-xs text-muted">{TRUNCATED_BODY}</p>
      ) : null}
      {entry.lineComments > 0 ? (
        <p className="mt-1 text-xs text-muted">
          {entry.lineComments} line{" "}
          {entry.lineComments === 1 ? "comment" : "comments"}
        </p>
      ) : null}
    </TimelineItem>
  );
}
