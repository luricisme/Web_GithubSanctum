"use client";

import { RefreshCwIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatExact, isoAt } from "@/lib/inbox/format";

type Props = { onRefresh: () => void };

// The page's single h1, the sample-data marker, the fixed "last fetched" time and Refresh.
export function InboxHeader({ onRefresh }: Props) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl">Pull requests</h1>
        <Badge variant="outline">Sample data</Badge>
      </div>
      <div className="flex items-center gap-3">
        <p className="text-xs text-muted">
          Last fetched <time dateTime={isoAt(0)}>{formatExact(0)}</time>
        </p>
        <Button variant="default" size="sm" onClick={onRefresh}>
          <RefreshCwIcon aria-hidden="true" />
          Refresh
        </Button>
      </div>
    </header>
  );
}
