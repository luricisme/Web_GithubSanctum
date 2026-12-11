"use client";

import { RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useRefresh } from "./useRefresh";

type Props = {
  /** A fetch was already running when the page loaded. */
  running: boolean;
  /** A rate limit is in force for this much longer, by the server's clock. */
  retryInMs: number | null;
  connectionsHref: string;
};

// The Refresh button of the header: the fetch itself is in useRefresh. While it runs the button
// says so and a second press does nothing.
export function RefreshButton({ running, retryInMs, connectionsHref }: Props) {
  const { busy, limited, message, notConnected, start } = useRefresh({
    running,
    retryInMs,
  });

  return (
    <div className="flex items-center gap-3">
      <p role="status" className="text-xs text-muted">
        {message}
        {notConnected ? (
          <>
            {" "}
            <Link
              href={connectionsHref}
              className="underline underline-offset-4"
            >
              Open Connections
            </Link>
          </>
        ) : null}
      </p>
      <Button
        variant="default"
        size="sm"
        // aria-disabled, not disabled: a disabled button cannot be focused, and the keyboard user
        // would lose their place while the fetch runs.
        aria-disabled={busy || limited}
        data-busy={busy ? "true" : undefined}
        onClick={start}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        <RefreshCwIcon
          aria-hidden="true"
          className={busy ? "motion-safe:animate-spin" : undefined}
        />
        {busy ? "Fetching…" : "Refresh"}
      </Button>
    </div>
  );
}
