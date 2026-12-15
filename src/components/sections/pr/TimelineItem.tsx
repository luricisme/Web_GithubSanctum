import type { ReactNode } from "react";
import { CURRENT_RING, timelineDomId } from "@/lib/pr/dom";
import { Avatar } from "@/components/ui/avatar";
import { visibleEscapes } from "@/lib/pr/text";
import { cn } from "@/lib/utils";
import { NewMarker } from "./NewMarker";

// The frame every timeline entry shares: a hairline separates entries, and the head line holds who
// (a pastel avatar and the login) and when. Everything in the timeline comes from GitHub.
export function TimelineItem({
  kind,
  author,
  children,
  meta,
  className,
  itemId,
  isNew = false,
}: {
  kind: "comment" | "review" | "commit";
  // Gives the entry an id, so the thread panel can jump to it (general comments and reviews).
  itemId?: string;
  // Came after my previous visit, from somebody else.
  isNew?: boolean;
  author: string;
  meta: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <li
      data-kind={kind}
      id={itemId ? timelineDomId(itemId) : undefined}
      data-item-id={itemId}
      tabIndex={itemId ? -1 : undefined}
      className={cn(
        itemId && `scroll-mt-16 ${CURRENT_RING}`,
        "bw-b-hair border-b-rule py-3",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Avatar login={author} />
          <span className="font-medium break-all text-ink">
            {visibleEscapes(author)}
          </span>
        </span>
        {isNew ? <NewMarker /> : null}
        {meta}
      </div>
      {children}
    </li>
  );
}

export function GithubLink({
  href,
  children,
  label,
}: {
  href: string | null;
  children: ReactNode;
  label?: string;
}) {
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      className="text-xs text-accent underline hover:text-ink"
    >
      {children}
    </a>
  );
}

export const TRUNCATED_BODY =
  "Showing the first part. Open on GitHub for the rest.";
