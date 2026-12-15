import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { inboxHref } from "@/lib/inbox/query-string";
import type { CiState, ReviewState } from "@/lib/inbox/schema";
import { CiBadge, LabelBadge, ReviewBadge } from "../inbox/StatusBadges";

export type PrHeaderData = {
  title: string;
  owner: string;
  repo: string;
  number: number;
  head: string;
  base: string;
  isDraft: boolean;
  ci: CiState;
  review: ReviewState;
  // A github.com address, or null when there is no safe one.
  url: string | null;
};

// Title, repository, branches, status and the two links. It comes from the stored inbox row so it
// can be sent in the first HTML, before GitHub answers; every value is plain text. Whether the
// head branch lives in a fork changes nothing here (spec US1-7).
export function PrHeader({
  data,
  back,
}: {
  data: PrHeaderData;
  // The `back` value of the PR address; it is re-parsed, so nothing but the inbox query survives.
  back?: string | string[];
}) {
  const url = data.url?.startsWith("https://github.com/") ? data.url : null;
  return (
    <header className="flex flex-col gap-3">
      <div>
        <Button asChild variant="ghost" size="xs">
          <Link href={inboxHref(back)} prefetch={false}>
            <ArrowLeftIcon aria-hidden="true" />
            Back to inbox
          </Link>
        </Button>
      </div>
      <h1 className="m-0 text-2xl leading-tight font-medium break-words text-ink">
        {data.title}
      </h1>
      <p className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted">
        <span className="break-all">
          {data.owner}/{data.repo}
        </span>
        <span>#{data.number}</span>
        <span className="font-mono break-all">
          {data.head} into {data.base}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {data.isDraft ? <LabelBadge label="draft" /> : null}
        <CiBadge state={data.ci} />
        <ReviewBadge state={data.review} />
        {url ? (
          <Button asChild variant="outline" size="xs">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLinkIcon aria-hidden="true" />
              Open on GitHub
            </a>
          </Button>
        ) : null}
      </div>
    </header>
  );
}
