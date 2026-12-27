import {
  BanIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  MessageSquareIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { TimelineEntry } from "@/lib/pr/schema";
import { ProposalSlot } from "../resolve/ProposalBox";
import { TargetCheckbox } from "../resolve/TargetCheckbox";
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
    variant: "review-approved",
  },
  changes_requested: {
    icon: CircleAlertIcon,
    text: "Changes requested",
    variant: "review-changes",
  },
  commented: {
    icon: MessageSquareIcon,
    text: "Commented",
    variant: "secondary",
  },
  dismissed: { icon: BanIcon, text: "Dismissed", variant: "secondary" },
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
  const { icon: Icon, text, variant } = VERDICT[entry.verdict];
  return (
    <TimelineItem
      kind="review"
      author={entry.author}
      isNew={isNew}
      itemId={entry.body.trim() !== "" ? entry.id : undefined}
      meta={
        <>
          <Badge variant={variant}>
            <Icon aria-hidden="true" />
            <span className="sr-only">Review: </span>
            {text}
          </Badge>
          <TimeStamp iso={entry.submittedAt} now={now} />
          <GithubLink href={entry.url}>Open on GitHub</GithubLink>
          {entry.body.trim() !== "" ? <DoneToggle itemId={entry.id} /> : null}
          {entry.body.trim() !== "" ? (
            <TargetCheckbox
              refKey={`comment:${entry.id}`}
              label={`the review summary by ${entry.author}`}
            />
          ) : null}
        </>
      }
    >
      {entry.body.trim() !== "" ? <Markdown source={entry.body} /> : null}
      {entry.bodyTruncated ? (
        <p className="text-xs text-muted">{TRUNCATED_BODY}</p>
      ) : null}
      {entry.body.trim() !== "" ? (
        <ProposalSlot refKey={`comment:${entry.id}`} />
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
