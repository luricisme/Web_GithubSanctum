"use client";

import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  filterEntries,
  type PanelEntry,
  type PanelFilter,
} from "@/lib/pr/panel";
import { FindingsList } from "../review/FindingsList";
import { TargetCheckbox } from "../resolve/TargetCheckbox";
import { useDone } from "./DoneToggle";
import { NewMarker } from "./NewMarker";
import { useFrame } from "./PrFrame";
import { StateBadge } from "./ThreadState";

type Props = {
  entries: PanelEntry[];
  initialFilter: PanelFilter;
  // Threads nobody resolved: the number the inbox row shows for the same pull request.
  unresolvedThreads: number;
};

function Entry({ entry }: { entry: PanelEntry }) {
  const { current, jump } = useFrame();
  // A resolved thread, and a comment already marked done, cannot be ticked (feature 009).
  const tickable = entry.state !== "resolved" && entry.state !== "done";
  return (
    <li className="m-0 list-none bw-b-hair border-b-rule">
      {tickable ? (
        <TargetCheckbox
          refKey={`${entry.kind === "thread" ? "thread" : "comment"}:${entry.id}`}
          label={`${entry.where}${entry.kind === "thread" ? "" : ` by ${entry.author}`}`}
          className="flex items-center gap-1.5 px-2 pt-2"
        />
      ) : null}
      <button
        type="button"
        data-panel-entry={entry.id}
        aria-current={current === entry.id ? "true" : undefined}
        onClick={() =>
          jump({
            id: entry.id,
            kind: entry.kind,
            target: entry.target,
            tab: entry.tab,
          })
        }
        className="block w-full cursor-pointer px-2 py-2 text-left text-sm hover:bg-paper-2 aria-[current=true]:bw-l-bar aria-[current=true]:border-l-focus aria-[current=true]:bg-paper-2"
      >
        <span className="block font-mono text-xs break-all text-muted">
          {entry.where}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex min-w-0 items-center gap-2">
            <Avatar login={entry.author} size="sm" />
            <span className="font-medium break-all text-ink">
              {entry.author}
            </span>
          </span>
          {entry.state ? <StateBadge state={entry.state} /> : null}
          {entry.isNew ? <NewMarker /> : null}
        </span>
        <span className="mt-0.5 block break-words text-ink">
          {entry.excerpt}
        </span>
        {entry.kind === "thread" ? (
          <span className="block text-xs text-muted">
            {entry.replies} {entry.replies === 1 ? "reply" : "replies"}
          </span>
        ) : null}
      </button>
    </li>
  );
}

function PanelBody({
  threads,
  general,
  filter,
  onFilter,
  unresolvedThreads,
}: {
  threads: PanelEntry[];
  general: PanelEntry[];
  filter: PanelFilter;
  onFilter: (filter: PanelFilter) => void;
  unresolvedThreads: number;
}) {
  return (
    <div className="flex flex-col gap-3 p-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <h2 className="m-0 text-base font-bold text-ink">
            Threads and comments
          </h2>
          <p className="m-0 text-xs text-muted">
            {unresolvedThreads} unresolved{" "}
            {unresolvedThreads === 1 ? "thread" : "threads"}
          </p>
        </div>
        <div role="group" aria-label="Show" className="flex gap-1">
          {(
            [
              ["unresolved", "Unresolved"],
              ["all", "All"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="xs"
              variant={filter === value ? "default" : "outline"}
              aria-pressed={filter === value}
              onClick={() => onFilter(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      {threads.length > 0 ? (
        <ul aria-label="Threads" className="m-0 list-none p-0">
          {threads.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-muted">
          {filter === "unresolved" ? "No unresolved threads." : "No threads."}
        </p>
      )}
      <h3 className="m-0 text-sm font-bold text-ink">
        General comments ({general.length})
      </h3>
      {general.length > 0 ? (
        <ul aria-label="General comments" className="m-0 list-none p-0">
          {general.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-muted">
          {filter === "unresolved"
            ? "No general comments left to do."
            : "No general comments."}
        </p>
      )}
      <FindingsList />
    </div>
  );
}

// The side panel: every thread and general comment, filtered Unresolved or All, each a button that
// jumps to it (the frame does the jump). From 1024 px it is a column beside the view; below that it
// is a closed <details> above it. Both are drawn and CSS shows one, so no script decides which.
export function ThreadPanel({
  entries,
  initialFilter,
  unresolvedThreads,
}: Props) {
  const [filter, setFilter] = useState<PanelFilter>(initialFilter);
  const done = useDone();
  // A done mark changes at once, here and in the timeline, before the server has answered.
  const live = entries.map((entry) =>
    entry.kind === "general" && done
      ? { ...entry, state: done.done.has(entry.id) ? ("done" as const) : null }
      : entry,
  );
  const shown = filterEntries(live, filter);
  const threads = shown.filter((entry) => entry.kind === "thread");
  const general = shown.filter((entry) => entry.kind === "general");
  const body = (
    <PanelBody
      threads={threads}
      general={general}
      filter={filter}
      onFilter={setFilter}
      unresolvedThreads={unresolvedThreads}
    />
  );
  return (
    <>
      <details className="rounded-card bw-hair border-rule lg:hidden group-data-[tab=files]/frame:lg:block">
        <summary className="cursor-pointer rounded-card bg-paper-2 px-3 py-2 text-base font-medium text-ink">
          Threads and comments ({shown.length})
        </summary>
        {body}
      </details>
      <div className="hidden rounded-card bw-hair border-rule lg:block group-data-[tab=files]/frame:lg:hidden">
        {body}
      </div>
    </>
  );
}
