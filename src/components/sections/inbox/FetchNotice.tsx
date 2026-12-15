import { AlertTriangleIcon, InfoIcon } from "lucide-react";
import Link from "next/link";
import type { InboxView } from "@/lib/inbox/schema";
import { cn } from "@/lib/utils";
import { RefreshAction } from "./RefreshAction";

type Notice = NonNullable<InboxView["notice"]>;

// The data on screen is old or incomplete, and why (contracts/inbox-data-and-states.md). The colours
// reuse the CI-state roles on purpose: --color-ci-pending* for "attention, the data is stale" and
// --color-label-changed* for "informational, some of it is missing". No new token (FR-029); the
// meaning is always in the words and the icon, never in the colour alone.
export function FetchNotice({
  notice,
  connectionsHref,
}: {
  notice: Notice | null;
  connectionsHref: string;
}) {
  if (!notice) return null;
  const informational = notice.kind === "partial";
  const Icon = informational ? InfoIcon : AlertTriangleIcon;
  return (
    <div
      role="status"
      data-notice={notice.kind}
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bw-hair px-3 py-2 text-sm [--color-focus:var(--color-on-pastel)]",
        informational
          ? "border-label-changed bg-label-changed-bg text-label-changed"
          : "border-ci-pending bg-ci-pending-bg text-ci-pending",
      )}
    >
      <p className="m-0 flex min-w-0 items-start gap-2">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{notice.text}</span>
      </p>
      {notice.kind === "out_of_date" ? <RefreshAction label="Retry" /> : null}
      {notice.kind === "partial" ? (
        <Link
          href={connectionsHref}
          className="text-sm underline underline-offset-4"
        >
          Open Connections
        </Link>
      ) : null}
    </div>
  );
}
