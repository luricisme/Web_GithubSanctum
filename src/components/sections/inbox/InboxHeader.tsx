import Link from "next/link";
import type { InboxView } from "@/lib/inbox/schema";
import { RefreshButton } from "./RefreshButton";

type Props = {
  lastFetch: InboxView["lastFetch"];
  running: boolean;
  retryInMs: number | null;
  connectionsHref: string;
  /** Drafts kept read-only after their pull request closed; the link shows only when there are some. */
  closedDrafts?: number;
};

// The page's single h1, when the data was last fetched, and Refresh. The time always shows
// (product brief 6.1); "Never fetched" until the first run has stored data.
export function InboxHeader({
  lastFetch,
  running,
  retryInMs,
  connectionsHref,
  closedDrafts = 0,
}: Props) {
  return (
    <header className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
      <h1 className="text-xl">Pull requests</h1>
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <p className="text-xs text-muted">
          {lastFetch ? (
            <>
              Last fetched{" "}
              <time dateTime={lastFetch.finishedAt}>
                {lastFetch.finishedLabel}
              </time>
            </>
          ) : (
            "Never fetched"
          )}
        </p>
        {closedDrafts > 0 ? (
          <Link
            href="/drafts"
            className="text-xs text-accent underline underline-offset-4 hover:text-ink"
          >
            Drafts of closed PRs ({closedDrafts})
          </Link>
        ) : null}
        <RefreshButton
          running={running}
          retryInMs={retryInMs}
          connectionsHref={connectionsHref}
        />
      </div>
    </header>
  );
}
