"use client";

import { useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  applyQuery,
  defaultQuery,
  type InboxQuery,
  type Tab,
} from "@/lib/inbox/query";
import { SAMPLE_PRS } from "@/lib/inbox/sample-data";
import type { InboxState as InboxStateName } from "@/lib/inbox/state";
import { InboxHeader } from "./InboxHeader";
import { InboxState } from "./InboxState";
import { InboxToolbar } from "./InboxToolbar";
import { NoticeStatus, useNotice } from "./NoticeStatus";
import { PrRow } from "./PrRow";

const TABS: { value: Tab; label: string }[] = [
  { value: "mine", label: "My PRs" },
  { value: "review", label: "Awaiting my review" },
];

const repositoriesOn = (tab: Tab) =>
  [
    ...new Set(
      SAMPLE_PRS.filter((pr) => pr.tab === tab).map(
        (pr) => `${pr.repository.owner}/${pr.repository.name}`,
      ),
    ),
  ].sort();

// `forcedState` comes from the ?state= address so every state can be reviewed (contracts/inbox-states.md).
export function InboxScreen({
  forcedState = "ready",
}: {
  forcedState?: InboxStateName;
}) {
  const [query, setQuery] = useState<InboxQuery>(defaultQuery);
  const [forced, setForced] = useState<InboxStateName>(forcedState);
  const { notice, notify } = useNotice();
  // Tests wait for data-hydrated before they type. A ref callback runs once the screen is
  // interactive and, unlike state, costs no second render.
  const markHydrated = (element: HTMLDivElement | null) => {
    if (element) element.dataset.hydrated = "true";
  };

  const repositories = useMemo(() => repositoriesOn(query.tab), [query.tab]);
  const { rows, isNoMatch } = useMemo(
    () => applyQuery(SAMPLE_PRS, query),
    [query],
  );
  // A forced state wins; otherwise filters that remove every row derive the no-match state.
  const state: InboxStateName =
    forced !== "ready" ? forced : isNoMatch ? "empty-no-match" : "ready";

  const change = (patch: Partial<InboxQuery>) =>
    setQuery((current) => ({ ...current, ...patch }));

  const clearFilters = () => {
    setQuery((current) => ({ ...defaultQuery, tab: current.tab }));
    setForced("ready");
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
      <InboxState state={state} notify={notify} onClearFilters={clearFilters} />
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
        <InboxHeader onRefresh={() => notify("Refresh")} />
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
