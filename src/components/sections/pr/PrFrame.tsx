"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AiCommentNav } from "../review/AiCommentNav";

export type PrView = {
  value: string;
  label: string;
  // Rendered on the server and passed in: this component never receives Markdown as text.
  content: ReactNode;
};

/** What the thread panel asks the frame to bring into view. */
export type JumpTarget = {
  id: string;
  kind: "thread" | "general" | "comment";
  // The id of the element to jump to, and the view that holds it.
  target: string;
  tab: string;
};

type FrameContext = {
  /** The id of the panel entry whose target was jumped to last. */
  current: string | null;
  jump: (entry: JumpTarget) => void;
};

const Context = createContext<FrameContext>({ current: null, jump: () => {} });

export const useFrame = () => useContext(Context);

type Props = {
  views: PrView[];
  initialTab: string;
  // The thread panel: above the view below 1024 px, to its right from there.
  panel?: ReactNode;
};

/** Opens a <details> and every <details> around it, so the element inside can be seen. */
function openAround(element: Element) {
  for (
    let node: Element | null = element;
    node;
    node = node.parentElement?.closest("details") ?? null
  ) {
    if (node instanceof HTMLDetailsElement) node.open = true;
  }
}

const isShown = (element: Element) => element.getClientRects().length > 0;

function findTarget(entry: JumpTarget): HTMLElement | null {
  const candidates =
    entry.kind === "thread" || entry.kind === "comment"
      ? // A split diff keeps a second, unified copy for narrow screens: take the one on show.
        Array.from(
          document.querySelectorAll<HTMLElement>(
            entry.kind === "thread"
              ? `[data-thread-id="${CSS.escape(entry.id)}"]`
              : `[data-comment-id="${CSS.escape(entry.target)}"]`,
          ),
        )
      : [document.getElementById(entry.target)].filter(
          (element): element is HTMLElement => element !== null,
        );
  candidates.forEach(openAround);
  return candidates.find(isShown) ?? candidates[0] ?? null;
}

// Tests wait for data-hydrated before they press keys: a ref callback runs once the frame is
// interactive and, unlike state, costs no second render.
const markHydrated = (element: HTMLElement | null) => {
  if (element) element.dataset.hydrated = "true";
};

// Shows one view at a time and keeps all of them mounted, so a view keeps its place when you
// switch away and back (spec FR-003). The tab is mirrored into ?tab= without adding history
// entries. It also owns "jump": switch to the view that holds the target, open the file around it,
// scroll it into view, focus it and mark it as the current one; Escape goes back to the panel.
export function PrFrame({ views, initialTab, panel }: Props) {
  const first = views[0]?.value ?? "";
  const [tab, setTab] = useState(
    views.some((view) => view.value === initialTab) ? initialTab : first,
  );
  const [current, setCurrent] = useState<string | null>(null);
  const scrolls = useRef<Record<string, number>>({});
  const mounted = useRef(false);
  const pending = useRef<JumpTarget | null>(null);

  const run = useCallback((entry: JumpTarget) => {
    const element = findTarget(entry);
    if (!element) return;
    document
      .querySelectorAll("[data-current]")
      .forEach((other) => other.removeAttribute("data-current"));
    element.setAttribute("data-current", "true");
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    element.scrollIntoView({
      // A comment is under its line of code: keep that line in view.
      block: entry.kind === "comment" ? "center" : "start",
      behavior: reduced ? "instant" : "smooth",
    });
    element.focus({ preventScroll: true });
    setCurrent(entry.id);
  }, []);

  useLayoutEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    window.scrollTo(0, scrolls.current[tab] ?? 0);
    const waiting = pending.current;
    pending.current = null;
    if (waiting) run(waiting);
  }, [tab, run]);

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

  const jump = (entry: JumpTarget) => {
    if (entry.tab !== tab && views.some((view) => view.value === entry.tab)) {
      pending.current = entry;
      change(entry.tab);
    } else {
      run(entry);
    }
  };

  // Escape in the jumped-to item goes back to its entry in the panel.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !current) return;
    const target = document.querySelector("[data-current]");
    if (!target?.contains(document.activeElement)) return;
    // The panel is drawn twice (beside the view, and as a <details> below 1024 px): use the one on show.
    const entries = Array.from(
      document.querySelectorAll<HTMLElement>(
        `[data-panel-entry="${CSS.escape(current)}"]`,
      ),
    );
    entries.forEach(openAround);
    (entries.find(isShown) ?? entries[0])?.focus();
  };

  if (views.length === 1) {
    return (
      <Context.Provider value={{ current, jump }}>
        <div
          className="flex flex-col gap-3"
          data-pr-frame=""
          ref={markHydrated}
          onKeyDown={onKeyDown}
        >
          {panel}
          {views[0].content}
        </div>
      </Context.Provider>
    );
  }

  return (
    <Context.Provider value={{ current, jump }}>
      <Tabs
        value={tab}
        onValueChange={change}
        onKeyDown={onKeyDown}
        data-pr-frame=""
        data-tab={tab}
        ref={markHydrated}
        className="group/frame gap-3 lg:grid lg:grid-cols-4 lg:gap-x-6"
      >
        {/* Sticky, so a person deep in one view can switch without scrolling up first. */}
        <div
          data-tab-row=""
          className="sticky top-0 z-20 flex flex-wrap items-center gap-2 bg-paper py-2 lg:col-span-3 group-data-[tab=files]/frame:lg:col-span-4"
        >
          <TabsList aria-label="Pull request views">
            {views.map((view) => (
              <TabsTrigger key={view.value} value={view.value}>
                {view.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <AiCommentNav />
        </div>
        {panel ? (
          // The panel spans both rows, so its height must not count toward them: with two auto rows the extra
          // would be split and open a gap under the tabs (growing with every draft comment). `contain: size`
          // makes the wrapper as tall as the rows, and the sticky panel scrolls inside it. (A `1fr` row does
          // the same but pushed INP with a large draft over 200 ms.)
          //
          // On the Files tab the code needs the width, so the panel is only the closed strip
          // above the files, at every width (feature 008, research R6).
          <div className="min-w-0 lg:col-start-4 lg:row-span-2 lg:row-start-1 lg:[contain:size] group-data-[tab=files]/frame:lg:col-span-4 group-data-[tab=files]/frame:lg:col-start-1 group-data-[tab=files]/frame:lg:row-span-1 group-data-[tab=files]/frame:lg:row-start-auto group-data-[tab=files]/frame:lg:[contain:none]">
            <div className="lg:sticky lg:top-4 lg:max-h-screen lg:overflow-y-auto group-data-[tab=files]/frame:lg:static group-data-[tab=files]/frame:lg:max-h-none group-data-[tab=files]/frame:lg:overflow-visible">
              {panel}
            </div>
          </div>
        ) : null}
        {views.map((view) => (
          // forceMount keeps the inactive view in the page, and Radix then leaves it visible: hide it.
          <TabsContent
            key={view.value}
            value={view.value}
            forceMount
            className="min-w-0 data-[state=inactive]:hidden lg:col-span-3 group-data-[tab=files]/frame:lg:col-span-4"
          >
            {view.content}
          </TabsContent>
        ))}
      </Tabs>
    </Context.Provider>
  );
}
