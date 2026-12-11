"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { startRefresh } from "@/app/actions";
import { timeLabel } from "@/lib/inbox/derive";
import { errorCodeSchema, sentenceFor } from "@/lib/inbox/messages";

const POLL_MS = 1500;
const GIVE_UP_MS = 120_000;

type Phase = "idle" | "starting" | "running";

type Options = {
  /** A fetch was already running when the page loaded. */
  running: boolean;
  /** A rate limit is in force for this much longer, by the server's clock. */
  retryInMs: number | null;
};

// Starts a fetch and watches it (contracts/inbox-data-and-states.md "Refresh protocol"): the action
// returns at once, the hook polls the read-only status route, and the page refreshes when the run
// ends. Used by the Refresh button and by every Retry, so they all behave the same way.
export function useRefresh({ running, retryInMs }: Options) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(running ? "running" : "idle");
  const [message, setMessage] = useState<string>("");
  const [notConnected, setNotConnected] = useState(false);
  // How long a rate limit still lasts. The server counts it, so the browser never compares its own
  // clock with the server's; a timer clears it when the time has passed.
  const [limit, setLimit] = useState<{ ms: number } | null>(
    retryInMs !== null ? { ms: retryInMs } : null,
  );
  const startedAt = useRef<number>(0);

  // A new value (the page refreshes with a fresh rate-limit notice) replaces the old one. React's
  // documented way to follow a changed prop is to adjust state while rendering, not in an effect.
  const [seenRetryInMs, setSeenRetryInMs] = useState(retryInMs);
  if (seenRetryInMs !== retryInMs) {
    setSeenRetryInMs(retryInMs);
    setLimit(retryInMs !== null ? { ms: retryInMs } : null);
  }
  const limited = limit !== null;
  useEffect(() => {
    if (!limit) return;
    const timer = setTimeout(() => setLimit(null), limit.ms);
    return () => clearTimeout(timer);
  }, [limit]);

  const finish = useCallback(
    (status: { status: string | null; errorCode: string | null }) => {
      setPhase("idle");
      const code = errorCodeSchema.safeParse(status.errorCode);
      setMessage(
        status.status === "failed" && code.success
          ? sentenceFor(code.data)
          : "Updated just now.",
      );
      router.refresh();
    },
    [router],
  );

  useEffect(() => {
    if (phase !== "running") return;
    startedAt.current ||= Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - startedAt.current > GIVE_UP_MS) {
        clearInterval(timer);
        setPhase("idle");
        setMessage(
          "The fetch is taking long. It keeps going in the background.",
        );
        return;
      }
      try {
        const response = await fetch("/api/fetch/status", {
          cache: "no-store",
        });
        const body = (await response.json()) as {
          running: boolean;
          status: string | null;
          errorCode: string | null;
        };
        if (!body.running) {
          clearInterval(timer);
          startedAt.current = 0;
          finish(body);
        }
      } catch {
        // a missed poll is not an error; the next one tries again
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [phase, finish]);

  const busy = phase !== "idle";

  const start = useCallback(async () => {
    if (busy || limited) return;
    setMessage("");
    setNotConnected(false);
    setPhase("starting");
    const result = await startRefresh();
    if (result.status === "started" || result.status === "already_running") {
      startedAt.current = Date.now();
      setPhase("running");
      setMessage("Fetching…");
    } else if (result.status === "rate_limited") {
      setLimit({ ms: result.retryInMs });
      setPhase("idle");
      setMessage(
        sentenceFor("rate_limited", {
          retryAtLabel: timeLabel(new Date(result.retryAt)),
        }),
      );
    } else if (result.status === "not_connected") {
      setPhase("idle");
      setNotConnected(true);
      setMessage(sentenceFor("not_connected"));
    } else {
      setPhase("idle");
      setMessage(sentenceFor("database_unavailable"));
    }
  }, [busy, limited]);

  return { busy, limited, message, notConnected, start };
}
