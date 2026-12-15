"use client";

import Link from "next/link";
import { HairlineFigure } from "@/components/illustrations/HairlineFigure";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { InboxView } from "@/lib/inbox/schema";
import type { ForcedState } from "@/lib/inbox/state";
import { RefreshAction } from "./RefreshAction";

type Props = {
  state: ForcedState;
  links: InboxView["links"];
  /** The reason of the `failed` state, when the stored run has one. */
  failure: InboxView["failure"];
  onClearFilters: () => void;
};

const SKELETON_ROWS = 10;
const GITHUB_PULLS_URL = "https://github.com/pulls";

const COPY = {
  "empty-none": {
    title: "No open pull requests",
    reason: "Nothing is waiting for you in your repositories right now.",
    figure: true,
  },
  "empty-hidden": {
    title: "No repositories selected",
    reason:
      "All repositories are hidden, or none is selected. Choose the repositories to follow.",
    figure: true,
  },
  "empty-unconnected": {
    title: "Not connected to GitHub yet",
    reason:
      "Connect your GitHub account in setup to see your pull requests here.",
    figure: true,
  },
  "empty-no-match": {
    title: "No pull requests match",
    reason: "No pull request matches the current filters or search.",
    figure: true,
  },
  failed: {
    title: "Could not load pull requests",
    reason:
      "GitHub did not answer, so nothing was updated. Check your connection, then try again.",
    figure: false,
  },
  "service-down": {
    title: "The local service is not running",
    reason:
      "The database or the .env file is missing, so nothing can be shown yet. Start the database, and check that .env has DATABASE_URL.",
    figure: false,
  },
} satisfies Record<
  Exclude<ForcedState, "loading">,
  { title: string; reason: string; figure: boolean }
>;

function LinkAction({
  href,
  children,
  external,
  primary,
}: {
  href: string;
  children: string;
  external?: boolean;
  primary?: boolean;
}) {
  return (
    <Button asChild variant={primary ? "default" : "outline"}>
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      ) : (
        <Link href={href}>{children}</Link>
      )}
    </Button>
  );
}

// The reason in plain words, the next step as a real action, and a figure on the four empty states
// only (contracts/inbox-data-and-states.md "Copy and next steps"). The text and actions are the
// same markup with or without the figure.
export function InboxState({ state, links, failure, onClearFilters }: Props) {
  if (state === "loading") {
    // Rows of the final height, so nothing shifts when the real ones arrive (FR-020).
    return (
      <>
        <p className="sr-only">Loading pull requests</p>
        <ul
          aria-busy="true"
          aria-label="Pull requests"
          className="m-0 list-none bw-t-hair border-rule p-0"
        >
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <li
              key={i}
              aria-hidden="true"
              className="grid content-center gap-2 bw-b-hair py-2 lg:h-14 lg:py-1"
            >
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </li>
          ))}
        </ul>
      </>
    );
  }

  const copy = COPY[state];
  const reason = state === "failed" && failure ? failure.text : copy.reason;
  return (
    <section
      aria-labelledby="inbox-state-title"
      className="grid justify-items-center gap-4 bw-t-hair border-rule px-4 py-10 text-center"
    >
      {copy.figure ? <HairlineFigure figure="empty" /> : null}
      <h2 id="inbox-state-title" className="text-lg">
        {copy.title}
      </h2>
      <p className="max-w-md text-sm text-ink-2">{reason}</p>
      <div className="flex flex-wrap items-start justify-center gap-3">
        {state === "empty-none" ? (
          <>
            <RefreshAction label="Refresh" primary />
            <LinkAction href={GITHUB_PULLS_URL} external>
              Open GitHub
            </LinkAction>
          </>
        ) : null}
        {state === "empty-hidden" ? (
          <LinkAction href={links.repositories} primary>
            Choose repositories
          </LinkAction>
        ) : null}
        {state === "empty-unconnected" ? (
          <LinkAction href={links.connections} primary>
            Go to Connections
          </LinkAction>
        ) : null}
        {state === "empty-no-match" ? (
          <Button onClick={onClearFilters}>Clear filters</Button>
        ) : null}
        {state === "failed" ? <RefreshAction label="Retry" primary /> : null}
        {state === "service-down" ? (
          <LinkAction href={links.schedule} primary>
            Show how to start
          </LinkAction>
        ) : null}
      </div>
    </section>
  );
}
