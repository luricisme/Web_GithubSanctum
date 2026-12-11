"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useRefresh } from "./useRefresh";

// A button that starts a fetch and says what is happening: Retry on a failed state or notice, and
// Refresh on the empty state. It uses the same hook as the header button, so a second press while a
// fetch runs does nothing and the server keeps to one fetch at a time.
export function RefreshAction({
  label,
  primary,
}: {
  label: string;
  primary?: boolean;
}) {
  const { busy, limited, message, notConnected, start } = useRefresh({
    running: false,
    retryInMs: null,
  });
  return (
    <div className="flex flex-col items-center gap-2">
      <Button
        variant={primary ? "default" : "outline"}
        aria-disabled={busy || limited}
        onClick={start}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        {busy ? "Fetching…" : label}
      </Button>
      <p role="status" className="min-h-4 text-xs text-muted">
        {message}
        {notConnected ? (
          <>
            {" "}
            <Link
              href="/setup/connections"
              className="underline underline-offset-4"
            >
              Open Connections
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
