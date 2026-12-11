"use client";

import { useTransition } from "react";
import { recheckConnections } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";

export function CheckAgainButton() {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => void (await recheckConnections()))
      }
    >
      {pending ? "Checking…" : "Check again"}
    </Button>
  );
}
