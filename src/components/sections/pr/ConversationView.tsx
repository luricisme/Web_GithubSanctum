import type { PrDetail } from "@/lib/pr/schema";
import { DoneStatus } from "./DoneToggle";
import { Markdown } from "./Markdown";
import { Timeline } from "./Timeline";
import { TRUNCATED_BODY } from "./TimelineItem";

// The Conversation view: the description, then everything that happened in time order.
export function ConversationView({
  detail,
  now,
  tracked = false,
  newIds,
}: {
  detail: PrDetail;
  now: Date;
  // Done marks are saved for a PR that is in the inbox only.
  tracked?: boolean;
  // Entries that came after my previous visit, from somebody else.
  newIds?: ReadonlySet<string>;
}) {
  return (
    <div className="flex flex-col gap-6">
      {tracked ? <DoneStatus /> : null}
      <section aria-labelledby="pr-description" className="min-w-0">
        <h2
          id="pr-description"
          className="m-0 mb-2 text-base font-bold text-ink"
        >
          Description
        </h2>
        {detail.body.trim() === "" ? (
          <p className="m-0 text-sm text-muted">No description</p>
        ) : (
          <div className="bw-l-bar border-l-source-github pl-4">
            <Markdown source={detail.body} />
            {detail.bodyTruncated ? (
              <p className="text-xs text-muted">{TRUNCATED_BODY}</p>
            ) : null}
          </div>
        )}
      </section>
      <section aria-labelledby="pr-timeline" className="min-w-0">
        <h2 id="pr-timeline" className="m-0 mb-1 text-base font-bold text-ink">
          Conversation
        </h2>
        <Timeline
          entries={detail.timeline}
          truncated={detail.timelineTruncated}
          now={now}
          newIds={newIds}
        />
      </section>
    </div>
  );
}
