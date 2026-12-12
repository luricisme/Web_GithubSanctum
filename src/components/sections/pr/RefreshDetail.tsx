"use client";

import { RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  // "refresh" sits next to the loaded time; "retry" sits in a notice after a failed load.
  variant: "refresh" | "retry";
  // A rate limit still lasts this long, by the server's clock; the button waits it out.
  retryInMs?: number | null;
};

const WORDS = {
  refresh: { idle: "Refresh", busy: "Refreshing…" },
  retry: { idle: "Try again", busy: "Trying again…" },
} as const;

// Asks the server to render the page again, which reads GitHub again. aria-disabled rather than
// disabled, so the keyboard user keeps their place; while one request runs a second does nothing.
export function RefreshDetail({ variant, retryInMs = null }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [waiting, setWaiting] = useState(retryInMs !== null && retryInMs > 0);

  useEffect(() => {
    if (!waiting || retryInMs === null) return;
    const timer = setTimeout(() => setWaiting(false), retryInMs);
    return () => clearTimeout(timer);
  }, [waiting, retryInMs]);

  const words = WORDS[variant];
  return (
    <>
      <Button
        variant={variant === "retry" ? "default" : "outline"}
        size={variant === "retry" ? "default" : "xs"}
        aria-disabled={pending || waiting}
        data-busy={pending ? "true" : undefined}
        onClick={() => {
          if (!pending && !waiting) startTransition(() => router.refresh());
        }}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        <RefreshCwIcon
          aria-hidden="true"
          className={pending ? "motion-safe:animate-spin" : undefined}
        />
        {pending ? words.busy : words.idle}
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {pending ? words.busy : ""}
      </span>
    </>
  );
}
