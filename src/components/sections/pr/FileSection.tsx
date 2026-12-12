import { ChevronRightIcon } from "lucide-react";
import { fileDomId } from "@/lib/pr/dom";
import type { ChangedFile, ReviewThread } from "@/lib/pr/schema";
import type { FilePlacement } from "@/lib/pr/threads";
import { visibleEscapes } from "@/lib/pr/text";
import type { DiffLayout } from "@/lib/settings/schema";
import { DiffTable } from "./DiffTable";
import { ThreadBox } from "./ThreadBox";
import { cn } from "@/lib/utils";
import { ViewedToggle } from "./ViewedToggle";

export const CHANGE_WORD = {
  added: "Added",
  modified: "Modified",
  deleted: "Deleted",
  renamed: "Renamed",
} as const;

export const filePathLabel = (file: ChangedFile) =>
  visibleEscapes(
    file.previousPath ? `${file.previousPath} → ${file.path}` : file.path,
  );

export const threadCountOf = (placement: FilePlacement) =>
  placement.outdated.length +
  Object.values(placement.anchors).reduce((sum, list) => sum + list.length, 0);

function NoDiff({
  reason,
  githubUrl,
}: {
  reason: Extract<ChangedFile["diff"], { kind: "none" }>["reason"];
  githubUrl: string | null;
}) {
  const link = githubUrl ? (
    <a
      href={githubUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="whitespace-nowrap text-accent underline hover:text-ink"
    >
      open on GitHub
    </a>
  ) : (
    "open on GitHub"
  );
  return (
    <p className="m-0 px-3 py-3 text-sm text-muted">
      {reason === "renamed_only" ? (
        "Renamed, no content changes"
      ) : reason === "binary_or_empty" ? (
        "Binary or empty file: no text changes to show"
      ) : reason === "too_large" ? (
        <>Diff too large to show: {link}</>
      ) : (
        <>Diff not stored: {link}</>
      )}
    </p>
  );
}

type Props = {
  file: ChangedFile;
  index: number;
  // Whether the section starts open (research R5: closed when large).
  open: boolean;
  placement: FilePlacement;
  layout: DiffLayout;
  now: Date;
  newIds?: ReadonlySet<string>;
  // Marks are saved only for a PR in the inbox; otherwise there is no checkbox.
  marks: boolean;
  githubUrl: string | null;
};

// One file: a native <details> whose summary holds the path, change type, counts and the thread
// count. The Viewed checkbox is drawn over the right end of the summary row but is a sibling of the
// <details>, ahead of it in the tab order: a control inside a <summary> is nested interactive
// content, and clicking it would toggle the section.
export function FileSection({
  file,
  index,
  open,
  placement,
  layout,
  now,
  newIds,
  marks,
  githubUrl,
}: Props) {
  const threads = threadCountOf(placement);
  const diff = file.diff;
  return (
    <div className="relative">
      {marks ? (
        <div className="absolute top-2 right-3 z-10">
          <ViewedToggle path={file.path} />
        </div>
      ) : null}
      <details
        id={fileDomId(index)}
        data-file-path={file.path}
        open={open}
        className="group scroll-mt-16 bw-hair border-rule"
      >
        <summary
          className={cn(
            "flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 bg-paper-2 px-3 py-2 text-sm",
            // Room for the Viewed checkbox drawn over the right end of this row.
            marks && "pr-44",
          )}
        >
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 group-open:rotate-90"
          />
          <span className="min-w-0 grow basis-40 font-bold break-all text-ink">
            {filePathLabel(file)}
          </span>
          <span className="text-xs text-muted">
            {CHANGE_WORD[file.changeType]}
          </span>
          <span className="text-xs whitespace-nowrap">
            <span className="text-diff-add">+{file.additions}</span>{" "}
            <span className="text-diff-remove">&minus;{file.deletions}</span>
          </span>
          {threads > 0 ? (
            <span className="text-xs text-muted">
              {threads} {threads === 1 ? "thread" : "threads"}
            </span>
          ) : null}
        </summary>
        {diff.kind === "text" ? (
          layout === "split" ? (
            <>
              <div className="hidden md:block">
                <DiffTable
                  path={file.path}
                  patch={diff.patch}
                  layout="split"
                  anchors={placement.anchors}
                  now={now}
                  newIds={newIds}
                />
              </div>
              {/* Two columns do not fit on a phone: the same lines, unified, below 768 px. */}
              <div className="md:hidden">
                <DiffTable
                  path={file.path}
                  patch={diff.patch}
                  layout="unified"
                  anchors={placement.anchors}
                  now={now}
                  newIds={newIds}
                  idPrefix="m-"
                />
              </div>
            </>
          ) : (
            <DiffTable
              path={file.path}
              patch={diff.patch}
              layout="unified"
              anchors={placement.anchors}
              now={now}
              newIds={newIds}
            />
          )
        ) : (
          <NoDiff reason={diff.reason} githubUrl={githubUrl} />
        )}
        {placement.outdated.length > 0 ? (
          <OutdatedThreads
            threads={placement.outdated}
            now={now}
            newIds={newIds}
          />
        ) : null}
      </details>
    </div>
  );
}

function OutdatedThreads({
  threads,
  now,
  newIds,
}: {
  threads: ReviewThread[];
  now: Date;
  newIds?: ReadonlySet<string>;
}) {
  return (
    <div className="bw-t-hair border-t-rule px-3 py-2">
      <p className="m-0 text-xs font-bold text-muted">
        Threads that are not on a line of this diff
      </p>
      {threads.map((thread) => (
        <ThreadBox key={thread.id} thread={thread} now={now} newIds={newIds} />
      ))}
    </div>
  );
}
