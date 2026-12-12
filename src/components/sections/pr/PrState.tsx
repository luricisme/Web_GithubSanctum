import Link from "next/link";
import { Button } from "@/components/ui/button";
import { formatExactDate } from "@/lib/inbox/format";
import { inboxHref } from "@/lib/inbox/query-string";
import {
  nextStepFor,
  notTrackedCopy,
  sentenceFor,
  type ErrorCode,
} from "@/lib/inbox/messages";
import { RefreshDetail } from "./RefreshDetail";

export type PrStateProps = (
  | { kind: "invalid_address" }
  | {
      kind: "error";
      code: ErrorCode;
      retryAt: string | null;
      // A rate limit still lasts this long, by the server's clock: Try again waits it out.
      retryInMs?: number | null;
    }
  | { kind: "not_tracked"; url: string | null }
) & {
  // The `back` value of the PR address, re-parsed before it becomes a link.
  back?: string | string[];
  // 2 when the page already has a header with the title and this sits under it.
  level?: 1 | 2;
};

// Failures that a second attempt can fix.
const RETRYABLE: ReadonlySet<ErrorCode> = new Set([
  "network",
  "rate_limited",
  "github_unavailable",
]);

function copyFor(props: PrStateProps): { sentence: string; next: string } {
  if (props.kind === "invalid_address") {
    return {
      sentence: "This address is not a pull request.",
      next: "Go back to the inbox and open one from the list.",
    };
  }
  if (props.kind === "not_tracked") return notTrackedCopy();
  return {
    sentence: sentenceFor(props.code, {
      retryAtLabel: props.retryAt
        ? formatExactDate(new Date(props.retryAt))
        : undefined,
    }),
    next: nextStepFor(props.code),
  };
}

// A page that has no pull request to show: the sentence, what to do next, and the way out. Never
// a Hairline figure, a URL, a token or a stack (contracts/pr-detail-ui.md, "States").
export function PrState(props: PrStateProps) {
  const { sentence, next } = copyFor(props);
  const githubUrl =
    props.kind === "not_tracked" && props.url?.startsWith("https://github.com/")
      ? props.url
      : null;
  const Heading = props.level === 2 ? "h2" : "h1";
  return (
    <section
      aria-labelledby="pr-state-title"
      data-pr-state={props.kind}
      className="flex max-w-prose flex-col gap-3 py-8"
    >
      <Heading
        id="pr-state-title"
        className="m-0 text-xl leading-tight font-bold text-ink"
      >
        {sentence}
      </Heading>
      <p className="m-0 text-sm text-muted">{next}</p>
      <div className="flex flex-wrap items-center gap-2">
        {props.kind === "error" && RETRYABLE.has(props.code) ? (
          <RefreshDetail variant="retry" retryInMs={props.retryInMs} />
        ) : null}
        {githubUrl ? (
          <Button asChild variant="default">
            <a href={githubUrl} target="_blank" rel="noopener noreferrer">
              Open on GitHub
            </a>
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href={inboxHref(props.back)} prefetch={false}>
            Back to inbox
          </Link>
        </Button>
      </div>
    </section>
  );
}
