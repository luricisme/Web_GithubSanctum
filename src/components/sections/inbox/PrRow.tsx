"use client";

import { ExternalLinkIcon, MonitorIcon } from "lucide-react";
import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/inbox/format";
import type { InboxRow } from "@/lib/inbox/schema";
import { prHref } from "@/lib/pr/address";
import { LineCounts } from "../pr/LineCounts";
import { CiBadge, LabelBadge, NewBadge, ReviewBadge } from "./StatusBadges";

// `backQuery` is the inbox query string the PR page's "Back to inbox" link restores.
type Props = { pr: InboxRow; backQuery: string };

const plural = (n: number, one: string, many: string) =>
  `${formatCount(n)} ${n === 1 ? one : many}`;

// One row: a primary link, the repository, number and branch, status badges, and the fields
// that belong to the tab. Long values truncate with an ellipsis; the full value stays in the DOM
// and in the tooltip (FR-021). The row reflows rather than hiding fields (FR-023, research R12).
// Everything that comes from GitHub (title, branch, names) is rendered as plain text by React.
export function PrRow({ pr, backQuery }: Props) {
  const repository = `${pr.repository.owner}/${pr.repository.name}`;
  const exact = pr.updatedExact;
  const inApp = prHref(
    pr.repository.owner,
    pr.repository.name,
    pr.number,
    backQuery,
  );

  return (
    <li className="grid gap-2 bw-b-hair border-rule py-2 leading-tight xl:h-14 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center xl:gap-6 xl:py-1">
      <div className="min-w-0">
        <div className="relative flex min-w-0 items-center gap-2">
          {/* No prefetch: opening a PR is the user's action, a render must not look like one. */}
          <Link
            href={inApp}
            prefetch={false}
            className="peer min-w-0 truncate text-sm font-medium text-ink hover:underline"
          >
            {pr.title}
          </Link>
          {/* Full values on hover and keyboard focus (FR-021). Pure CSS: no script per row; Escape
              hides it (WCAG 1.4.13, see InboxScreen). Decorative: screen readers read the row. */}
          <span
            aria-hidden="true"
            data-tooltip=""
            className="absolute top-full left-0 z-50 hidden pt-1 peer-hover:block peer-focus-visible:block hover:block"
          >
            <span className="block w-max max-w-xs rounded-control bw-hair border-ink bg-ink px-3 py-1.5 text-xs break-words text-paper shadow-pop">
              <span className="block">{pr.title}</span>
              <span className="block">
                {repository} #{pr.number}
              </span>
              <span className="block font-mono">
                {pr.branch.head} into {pr.branch.base}
              </span>
              <span className="block">{exact}</span>
            </span>
          </span>
          <span className="shrink-0 empty:hidden">
            <NewBadge counts={pr.newActivity} />
          </span>
          {pr.labels.map((label) => (
            <span key={label} className="shrink-0">
              <LabelBadge label={label} />
            </span>
          ))}
        </div>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted xl:flex-nowrap">
          <span
            title={repository}
            className="max-w-full min-w-0 truncate xl:max-w-2/5"
          >
            {repository}
          </span>
          <span className="shrink-0">#{pr.number}</span>
          <span className="flex max-w-full min-w-0 items-center xl:flex-1">
            {/* The head gives way first; the base only when the head is gone. */}
            <span title={pr.branch.head} className="min-w-0 truncate font-mono">
              {pr.branch.head}
            </span>
            <span
              title={pr.branch.base}
              className="max-w-full shrink-0 truncate pl-1"
            >
              into <span className="font-mono">{pr.branch.base}</span>
            </span>
          </span>
          {/* As wide as the login, so the branches get the rest of the line. */}
          {pr.tab !== "mine" && (
            <span className="inline-flex shrink-0 items-center gap-1.5 xl:max-w-32">
              <Avatar login={pr.author.login} size="xs" />
              <span className="min-w-0 truncate">{pr.author.login}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 xl:justify-end">
        {pr.tab === "mine" ? (
          <span className="shrink-0 text-xs text-muted xl:w-24">
            {pr.unresolvedThreads} unresolved
          </span>
        ) : (
          <>
            {/* Fixed widths on lg so files and counts line up with the badges down the list. */}
            <span className="shrink-0 text-xs text-muted xl:w-16">
              {plural(pr.changedFiles, "file", "files")}
            </span>
            <LineCounts
              additions={pr.additions}
              deletions={pr.deletions}
              format={formatCount}
              className="xl:w-28"
            />
          </>
        )}
        <CiBadge state={pr.ci} />
        <ReviewBadge state={pr.review} />
        <time
          dateTime={pr.updatedAt}
          className="w-20 shrink-0 text-xs text-muted xl:text-right"
        >
          {pr.updatedLabel}
          <span className="sr-only">, {exact}</span>
        </time>
        <Button
          asChild
          variant="outline"
          size="xs"
          aria-label={`Open in app: ${pr.title}`}
        >
          <Link href={inApp} prefetch={false}>
            <MonitorIcon aria-hidden="true" />
            Open in app
          </Link>
        </Button>
        <Button
          asChild
          variant="outline"
          size="xs"
          aria-label={`Open on GitHub: ${pr.title}`}
        >
          <a href={pr.url} target="_blank" rel="noopener noreferrer">
            <ExternalLinkIcon aria-hidden="true" />
            Open on GitHub
          </a>
        </Button>
      </div>
    </li>
  );
}
