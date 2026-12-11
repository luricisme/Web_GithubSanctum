"use client";

import { useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  applyQuery,
  defaultQuery,
  type InboxQuery,
  type Tab,
} from "@/lib/inbox/query";
import type { InboxView } from "@/lib/inbox/schema";
import type { InboxState as InboxStateName } from "@/lib/inbox/state";
import { InboxHeader } from "./InboxHeader";
import { FetchNotice } from "./FetchNotice";
import { InboxState } from "./InboxState";
import { InboxToolbar } from "./InboxToolbar";
import { NoticeStatus, useNotice } from "./NoticeStatus";
import { PrRow } from "./PrRow";

const TABS: { value: Tab; label: string }[] = [
  { value: "mine", label: "My PRs" },
  { value: "review", label: "Awaiting my review" },
];

// The server decides the state from the stored data (contracts/inbox-data-and-states.md); the
// client keeps the tabs, search, sort and filters on the rows it was given. A ?state= address
// forces a state so each can be reviewed; `empty-no-match` also keeps the rows, so clearing the
// filters brings the list back.
export function InboxScreen({ view }: { view: InboxView }) {
  const [query, setQuery] = useState<InboxQuery>(defaultQuery);
  const [noMatchDismissed, setNoMatchDismissed] = useState(false);
  const { notice, notify } = useNotice();
  // Tests wait for data-hydrated before they type. A ref callback runs once the screen is
  // interactive and, unlike state, costs no second render.
  const markHydrated = (element: HTMLDivElement | null) => {
    if (element) element.dataset.hydrated = "true";
  };

  const repositoriesOn = (tab: Tab) => view.repositories[tab];
  const repositories = repositoriesOn(query.tab);
  const { rows, isNoMatch } = useMemo(
    () => applyQuery(view.rows, query),
    [view.rows, query],
  );
  // A state other than ready or no-match comes straight from the server; filters that remove
  // every row (or the no-match address) derive the no-match state.
  const forcedNoMatch = view.state === "empty-no-match" && !noMatchDismissed;
  const state: InboxStateName =
    view.state !== "ready" && view.state !== "empty-no-match"
      ? view.state
      : forcedNoMatch || isNoMatch
        ? "empty-no-match"
        : "ready";

  const change = (patch: Partial<InboxQuery>) =>
    setQuery((current) => ({ ...current, ...patch }));

  const clearFilters = () => {
    setQuery((current) => ({ ...defaultQuery, tab: current.tab }));
    setNoMatchDismissed(true);
  };

  const changeTab = (tab: Tab) =>
    setQuery((current) => ({
      ...current,
      tab,
      // A repository filter only makes sense on a tab that has that repository.
      repository: repositoriesOn(tab).includes(current.repository)
        ? current.repository
        : defaultQuery.repository,
    }));

  const list =
    state === "ready" ? (
      <ul
        aria-label="Pull requests"
        className="m-0 list-none bw-t-bar border-ink p-0"
      >
        {rows.map((pr) => (
          <PrRow key={pr.id} pr={pr} notify={notify} />
        ))}
      </ul>
    ) : (
      <InboxState
        state={state}
        links={view.links}
        failure={view.failure}
        onClearFilters={clearFilters}
      />
    );

  return (
    <>
      <div
        className="flex flex-col gap-3"
        data-inbox-state={state}
        ref={markHydrated}
        // Escape hides the CSS tooltips until the pointer or focus moves (WCAG 1.4.13).
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.dataset.tipOff = "";
        }}
        onPointerMove={(event) => delete event.currentTarget.dataset.tipOff}
        onFocusCapture={(event) => delete event.currentTarget.dataset.tipOff}
      >
        <InboxHeader
          lastFetch={view.lastFetch}
          running={view.running}
          retryInMs={
            view.notice?.kind === "rate_limited" ? view.notice.retryInMs : null
          }
          connectionsHref={view.links.connections}
        />
        <FetchNotice
          notice={state === "ready" ? view.notice : null}
          connectionsHref={view.links.connections}
        />
        <Tabs
          value={query.tab}
          onValueChange={(value) => changeTab(value as Tab)}
          className="gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <TabsList aria-label="Pull request lists">
              {TABS.map((tab) => (
                <TabsTrigger key={tab.value} value={tab.value}>
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
            <InboxToolbar
              query={query}
              repositories={repositories}
              onChange={change}
            />
          </div>
          {TABS.map((tab) => (
            <TabsContent key={tab.value} value={tab.value}>
              {list}
            </TabsContent>
          ))}
        </Tabs>
      </div>
      <NoticeStatus notice={notice} />
    </>
  );
}
