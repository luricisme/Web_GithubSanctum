"use client";

import { HairlineFigure } from "@/components/illustrations/HairlineFigure";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ForcedState } from "@/lib/inbox/state";

type Action = {
  label: string;
  // What the notice names for an action that waits for a later feature; omitted when it works now.
  later?: string;
};

type Copy = {
  title: string;
  reason: string;
  actions: Action[];
  figure: boolean;
};

// The reason in plain words, the next step, and a figure on the four empty states only
// (contracts/inbox-states.md). The text and actions are the same markup with or without the figure.
const COPY: Record<Exclude<ForcedState, "loading">, Copy> = {
  "empty-none": {
    title: "No open pull requests",
    reason: "Nothing is waiting for you in your repositories right now.",
    actions: [
      { label: "Refresh", later: "Refresh" },
      { label: "Open GitHub", later: "Open GitHub" },
    ],
    figure: true,
  },
  "empty-hidden": {
    title: "No repositories selected",
    reason:
      "All repositories are hidden, or none is selected. Choose the repositories to follow.",
    actions: [{ label: "Choose repositories", later: "Choose repositories" }],
    figure: true,
  },
  "empty-unconnected": {
    title: "Not connected to GitHub yet",
    reason:
      "Connect your GitHub account in setup to see your pull requests here.",
    actions: [{ label: "Go to setup", later: "Go to setup" }],
    figure: true,
  },
  "empty-no-match": {
    title: "No pull requests match",
    reason: "No pull request matches the current filters or search.",
    actions: [{ label: "Clear filters" }],
    figure: true,
  },
  failed: {
    title: "Could not load pull requests",
    reason:
      "GitHub did not answer, so nothing was updated. Check your connection, then try again.",
    actions: [{ label: "Retry", later: "Retry" }],
    figure: false,
  },
};

type Props = {
  state: ForcedState;
  notify: (what: string) => void;
  onClearFilters: () => void;
};

const SKELETON_ROWS = 10;

export function InboxState({ state, notify, onClearFilters }: Props) {
  if (state === "loading") {
    // Rows of the final height, so nothing shifts when the real ones arrive (FR-020).
    return (
      <>
        <p className="sr-only">Loading pull requests</p>
        <ul
          aria-busy="true"
          aria-label="Pull requests"
          className="m-0 list-none bw-t-bar border-ink p-0"
        >
          {Array.from({ length: SKELETON_ROWS }, (_, i) => (
            <li
              key={i}
              aria-hidden="true"
              className="grid content-center gap-2 bw-b-hair py-2 lg:h-16 lg:py-1.5"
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
  return (
    <section
      aria-labelledby="inbox-state-title"
      className="grid justify-items-center gap-4 bw-t-bar border-ink px-4 py-10 text-center"
    >
      {copy.figure ? <HairlineFigure figure="empty" /> : null}
      <h2 id="inbox-state-title" className="text-lg">
        {copy.title}
      </h2>
      <p className="max-w-md text-sm text-ink-2">{copy.reason}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {copy.actions.map((action, index) => (
          <Button
            key={action.label}
            variant={index === 0 ? "default" : "outline"}
            onClick={() =>
              action.later ? notify(action.later) : onClearFilters()
            }
          >
            {action.label}
          </Button>
        ))}
      </div>
    </section>
  );
}
