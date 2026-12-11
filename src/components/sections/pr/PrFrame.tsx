"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type PrView = {
  value: string;
  label: string;
  // Rendered on the server and passed in: this component never receives Markdown as text.
  content: ReactNode;
};

type Props = { views: PrView[]; initialTab: string };

// Shows one view at a time and keeps all of them mounted, so a view keeps its place when you
// switch away and back (spec FR-003). The tab is mirrored into ?tab= without adding history
// entries. With a single view there is nothing to choose, so no tab strip is drawn.
export function PrFrame({ views, initialTab }: Props) {
  const first = views[0]?.value ?? "";
  const [tab, setTab] = useState(
    views.some((view) => view.value === initialTab) ? initialTab : first,
  );
  const scrolls = useRef<Record<string, number>>({});
  const mounted = useRef(false);

  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    window.scrollTo(0, scrolls.current[tab] ?? 0);
  }, [tab]);

  const change = (next: string) => {
    scrolls.current[tab] = window.scrollY;
    setTab(next);
    const url = new URL(window.location.href);
    if (next === first) url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  };

  if (views.length === 1) return <div>{views[0].content}</div>;

  return (
    <Tabs value={tab} onValueChange={change} className="gap-3">
      {/* Sticky, so a person deep in one view can switch without scrolling up first. */}
      <div className="sticky top-0 z-20 bg-paper py-2">
        <TabsList aria-label="Pull request views">
          {views.map((view) => (
            <TabsTrigger key={view.value} value={view.value}>
              {view.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {views.map((view) => (
        // forceMount keeps the inactive view in the page, and Radix then leaves it visible: hide it.
        <TabsContent
          key={view.value}
          value={view.value}
          forceMount
          className="data-[state=inactive]:hidden"
        >
          {view.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
