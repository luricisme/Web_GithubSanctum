import { GitCommitHorizontalIcon } from "lucide-react";
import type { TimelineEntry } from "@/lib/pr/schema";
import { shortOid } from "@/lib/pr/text";
import { TimeStamp } from "./TimeStamp";
import { GithubLink, TimelineItem } from "./TimelineItem";

type Commit = Extract<TimelineEntry, { kind: "commit" }>;

export function TimelineCommit({
  entry,
  now,
  isNew = false,
}: {
  entry: Commit;
  now: Date;
  isNew?: boolean;
}) {
  const oid = shortOid(entry.oid);
  return (
    <TimelineItem
      kind="commit"
      author={entry.author}
      isNew={isNew}
      meta={
        <>
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            <GitCommitHorizontalIcon aria-hidden="true" className="size-4" />
            Commit
          </span>
          <TimeStamp iso={entry.authoredAt} now={now} />
          {entry.url ? (
            <GithubLink href={entry.url} label={`Commit ${oid} on GitHub`}>
              <code className="font-mono">{oid}</code>
            </GithubLink>
          ) : (
            <code className="font-mono text-xs text-muted">{oid}</code>
          )}
        </>
      }
    >
      <p className="mt-1 text-sm break-words text-ink">{entry.headline}</p>
    </TimelineItem>
  );
}
