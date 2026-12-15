"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { setViewed } from "@/app/pr/actions";
import { Checkbox } from "@/components/ui/checkbox";

// The viewed marks of one PR as the page shows them. A toggle changes at once and asks the server
// to save; if the server refuses, the change is undone and a short message says why. The marks
// are local: the accessible name always says so, because nothing here ever reaches GitHub.

type ViewedContext = {
  nodeId: string;
  viewed: ReadonlySet<string>;
  message: string | null;
  toggle: (path: string, viewed: boolean) => void;
};

const Context = createContext<ViewedContext | null>(null);

export function ViewedProvider({
  nodeId,
  initial,
  children,
}: {
  nodeId: string;
  initial: string[];
  children: ReactNode;
}) {
  const [viewed, setViewedPaths] = useState<ReadonlySet<string>>(
    () => new Set(initial),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const toggle = useCallback(
    (path: string, next: boolean) => {
      const apply = (on: boolean) =>
        setViewedPaths((current) => {
          const copy = new Set(current);
          if (on) copy.add(path);
          else copy.delete(path);
          return copy;
        });
      setMessage(null);
      apply(next);
      startTransition(async () => {
        const result = await setViewed({ nodeId, path, viewed: next });
        if (!result.ok) {
          apply(!next);
          setMessage(result.message);
        }
      });
    },
    [nodeId],
  );

  return (
    <Context.Provider value={{ nodeId, viewed, message, toggle }}>
      {children}
    </Context.Provider>
  );
}

function useViewed(): ViewedContext {
  const context = useContext(Context);
  if (!context) throw new Error("ViewedProvider is missing");
  return context;
}

/** "V viewed" for the summary line, kept in step with the checkboxes. */
export function ViewedCount() {
  const { viewed } = useViewed();
  return <>{viewed.size} viewed</>;
}

/** The reason a mark was not saved, announced politely; empty when all is well. */
export function ViewedStatus() {
  const { message } = useViewed();
  return (
    <p
      role="status"
      className={
        message
          ? "m-0 inline-block rounded-control bg-destructive-bg px-2 py-1 text-xs text-destructive"
          : "sr-only"
      }
    >
      {message}
    </p>
  );
}

// Sits over the right end of a file's summary row, not inside it: a control nested in a <summary>
// is a nested interactive element for assistive technology. Marking a file viewed closes its
// section, unmarking leaves it as it is.
export function ViewedToggle({ path }: { path: string }) {
  const { viewed, toggle } = useViewed();
  const checked = viewed.has(path);
  return (
    <span className="inline-flex shrink-0 items-center gap-2 text-xs text-ink">
      <Checkbox
        checked={checked}
        aria-label={`Viewed (local): ${path}`}
        className="size-6"
        onCheckedChange={(value) => {
          const next = value === true;
          toggle(path, next);
          if (next) {
            const section = document.querySelector<HTMLDetailsElement>(
              `details[data-file-path="${CSS.escape(path)}"]`,
            );
            if (section) section.open = false;
          }
        }}
      />
      <span aria-hidden="true">Viewed (local)</span>
    </span>
  );
}
