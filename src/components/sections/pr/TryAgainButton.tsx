"use client";

import { RefreshCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

// Asks the server to render the page again, which loads from GitHub again. aria-disabled rather
// than disabled, so the keyboard user keeps their place while it runs.
export function TryAgainButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      aria-disabled={pending}
      onClick={() => {
        if (!pending) startTransition(() => router.refresh());
      }}
      className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
    >
      <RefreshCwIcon aria-hidden="true" />
      {pending ? "Trying again…" : "Try again"}
    </Button>
  );
}
