"use client";

import { ExternalLinkIcon, MonitorIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatCount,
  formatExact,
  formatRelative,
  isoAt,
} from "@/lib/inbox/format";
import type { SamplePr } from "@/lib/inbox/schema";
import { CiBadge, LabelBadge, ReviewBadge } from "./StatusBadges";

type Props = { pr: SamplePr; notify: (what: string) => void };

const plural = (n: number, one: string, many: string) =>
  `${formatCount(n)} ${n === 1 ? one : many}`;

// One row: a primary link, the repository, number and branch, status badges, and the fields
// that belong to the tab. Long values truncate with an ellipsis; the full value stays in the DOM
// and in the tooltip (FR-021). The row reflows rather than hiding fields (FR-023, research R12).
export function PrRow({ pr, notify }: Props) {
  const repository = `${pr.repository.owner}/${pr.repository.name}`;
  const exact = formatExact(pr.updatedOffsetMinutes);

  return (
    <li className="grid gap-2 bw-b-hair py-2 lg:h-16 lg:py-1.5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-6">
      <div className="min-w-0">
        <div className="relative flex min-w-0 items-center gap-2">
          <a
            href={`#${pr.id}`}
            onClick={(event) => {
              event.preventDefault();
              notify(`Open ${repository} #${pr.number}`);
            }}
            className="peer min-w-0 truncate text-sm font-bold text-ink hover:text-accent"
          >
            {pr.title}
          </a>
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
              <span className="block">
                {pr.branch.head} into {pr.branch.base}
              </span>
              <span className="block">{exact}</span>
            </span>
          </span>
          {pr.labels.map((label) => (
            <span key={label} className="shrink-0">
              <LabelBadge label={label} />
            </span>
          ))}
        </div>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted lg:flex-nowrap">
          <span
            title={repository}
            className="max-w-full min-w-0 truncate lg:max-w-2/5"
          >
            {repository}
          </span>
          <span className="shrink-0">#{pr.number}</span>
          <span className="flex max-w-full min-w-0 items-center gap-1 lg:flex-1">
            <span title={pr.branch.head} className="min-w-0 truncate">
              {pr.branch.head}
            </span>
            <span className="shrink-0">into {pr.branch.base}</span>
          </span>
          {pr.tab === "mine" ? (
            <span className="shrink-0">{pr.unresolvedThreads} unresolved</span>
          ) : (
            <>
              <span className="shrink-0">{pr.author.login}</span>
              <span className="shrink-0">
                {plural(pr.changedFiles, "file", "files")}
              </span>
              <span className="shrink-0 text-diff-add">
                +{formatCount(pr.additions)}
              </span>
              <span className="shrink-0 text-diff-remove">
                &minus;{formatCount(pr.deletions)}
              </span>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 lg:justify-end">
        <CiBadge state={pr.ci} />
        <ReviewBadge state={pr.review} />
        <time
          dateTime={isoAt(pr.updatedOffsetMinutes)}
          className="w-20 shrink-0 text-xs text-muted lg:text-right"
        >
          {formatRelative(pr.updatedOffsetMinutes)}
          <span className="sr-only">, {exact}</span>
        </time>
        <Button
          variant="outline"
          size="xs"
          aria-label={`Open in app: ${pr.title}`}
          onClick={() => notify("Open in app")}
        >
          <MonitorIcon aria-hidden="true" />
          Open in app
        </Button>
        <Button
          variant="outline"
          size="xs"
          aria-label={`Open on GitHub: ${pr.title}`}
          onClick={() => notify("Open on GitHub")}
        >
          <ExternalLinkIcon aria-hidden="true" />
          Open on GitHub
        </Button>
      </div>
    </li>
  );
}
