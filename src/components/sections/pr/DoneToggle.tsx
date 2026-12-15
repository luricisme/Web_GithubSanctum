"use client";

import {
  createContext,
  useCallback,
  useContext,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { CheckIcon } from "lucide-react";
import { setDone } from "@/app/pr/actions";
import { Button } from "@/components/ui/button";

// The done marks of one PR's general comments and review summaries. A toggle changes at once and
// asks the server to save; if the server refuses, the change is undone and a short message says
// why. The marks are local: the name says so, because nothing here ever reaches GitHub.

type DoneContext = {
  done: ReadonlySet<string>;
  message: string | null;
  toggle: (itemId: string, done: boolean) => void;
};

const Context = createContext<DoneContext | null>(null);

export function DoneProvider({
  nodeId,
  initial,
  children,
}: {
  nodeId: string;
  initial: string[];
  children: ReactNode;
}) {
  const [done, setDonePaths] = useState<ReadonlySet<string>>(
    () => new Set(initial),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const toggle = useCallback(
    (itemId: string, next: boolean) => {
      const apply = (on: boolean) =>
        setDonePaths((current) => {
          const copy = new Set(current);
          if (on) copy.add(itemId);
          else copy.delete(itemId);
          return copy;
        });
      setMessage(null);
      apply(next);
      startTransition(async () => {
        const result = await setDone({ nodeId, itemId, done: next });
        if (!result.ok) {
          apply(!next);
          setMessage(result.message);
        }
      });
    },
    [nodeId],
  );

  return (
    <Context.Provider value={{ done, message, toggle }}>
      {children}
    </Context.Provider>
  );
}

/** The done marks as the page shows them now; null on a PR that cannot hold marks. */
export function useDone(): DoneContext | null {
  return useContext(Context);
}

/** The reason a mark was not saved, announced politely; empty when all is well. */
export function DoneStatus() {
  const context = useDone();
  const message = context?.message ?? null;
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

export function DoneToggle({ itemId }: { itemId: string }) {
  const context = useDone();
  if (!context) return null;
  const isDone = context.done.has(itemId);
  return (
    <Button
      type="button"
      size="xs"
      variant={isDone ? "default" : "outline"}
      aria-pressed={isDone}
      aria-label="Done (local)"
      onClick={() => context.toggle(itemId, !isDone)}
    >
      {isDone ? <CheckIcon aria-hidden="true" /> : null}
      Done
    </Button>
  );
}
