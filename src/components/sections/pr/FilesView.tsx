import type { PrDetail, PrMarks } from "@/lib/pr/schema";
import { placeThreads } from "@/lib/pr/threads";
import { visibleEscapes } from "@/lib/pr/text";
import { fileTree, treeOrder } from "@/lib/pr/tree";
import type { DiffLayout } from "@/lib/settings/schema";
import { CurrentFile } from "./CurrentFile";
import { FileList } from "./FileList";
import { FileSection } from "./FileSection";
import { LayoutToggle } from "./LayoutToggle";
import { LineCounts } from "./LineCounts";
import { SourceLegend } from "./NoteShell";
import { ThreadBox } from "./ThreadBox";
import { ViewedCount, ViewedProvider, ViewedStatus } from "./ViewedToggle";

// A file with more changed lines than this starts closed, and so does every file after this many
// diff lines have been laid out (research R5): closed content is not laid out, which keeps a PR of
// 300 files responsive.
const CLOSED_ABOVE_CHANGED = 400;
const CLOSED_AFTER_RENDERED = 1500;
// With more files than this the browser skips the open diffs out of sight too: every click on the page
// laid out and painted them all, which took up to 200 ms.
const SKIP_UNSEEN_ABOVE_FILES = 50;

const linesOf = (patch: string) => patch.split("\n").length;

export function openStates(
  files: PrDetail["files"],
  viewed: Record<string, true> = {},
): boolean[] {
  let rendered = 0;
  return files.map((file) => {
    const size = file.diff.kind === "text" ? linesOf(file.diff.patch) : 1;
    // A file already marked viewed starts closed, as it does when you mark it.
    const open =
      !viewed[file.path] &&
      rendered < CLOSED_AFTER_RENDERED &&
      file.additions + file.deletions <= CLOSED_ABOVE_CHANGED;
    if (open) rendered += size;
    return open;
  });
}

type Props = {
  detail: PrDetail;
  marks: PrMarks;
  // Marks are saved for a PR that is in the inbox; for any other the checkboxes are not shown.
  tracked: boolean;
  layout: DiffLayout;
  now: Date;
  // Thread comments that came after my previous visit, from somebody else.
  newIds?: ReadonlySet<string>;
};

// The Files changed view: totals, the tree of files, every file as a collapsible diff with its
// review threads, and a last group for threads on files that are not in this diff.
export function FilesView({
  detail: loaded,
  marks,
  tracked,
  layout,
  now,
  newIds,
}: Props) {
  // The diffs follow the order of the tree, so scrolling never jumps around in it (feature 015, FR-005).
  const files = treeOrder(fileTree(loaded.files.map((file) => file.path))).map(
    (index) => loaded.files[index],
  );
  const detail = { ...loaded, files };
  const tree = fileTree(files.map((file) => file.path));
  const placement = placeThreads(detail.files, detail.threads);
  const opens = openStates(detail.files, tracked ? marks.viewed : {});
  const githubUrl = detail.url ? `${detail.url}/files` : null;
  const { totals } = detail;

  const content = (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="m-0 text-sm text-ink">
          {totals.files} {totals.files === 1 ? "file" : "files"} &middot;{" "}
          <LineCounts
            additions={totals.additions}
            deletions={totals.deletions}
          />
          {tracked ? (
            <>
              {" "}
              &middot; <ViewedCount />
            </>
          ) : null}
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <SourceLegend />
          <LayoutToggle layout={layout} />
        </div>
      </div>
      {tracked ? (
        <ViewedStatus />
      ) : (
        <p className="m-0 text-xs text-muted">
          This pull request is not in your inbox, so marks are not saved.
        </p>
      )}
      {detail.filesTruncated ? (
        <p className="m-0 text-xs text-muted">
          Showing the first 3,000 files. Open on GitHub for the rest.
        </p>
      ) : null}
      {detail.files.length === 0 ? (
        <p className="m-0 text-sm text-muted">No files changed.</p>
      ) : (
        <>
          <CurrentFile />
          <div className="grid gap-4 rail:grid-cols-[var(--rail-w)_minmax(0,1fr)] rail:gap-6">
            {/* From 1360px the list is a rail that stays beside the files; below that it is one
                button above them, so the code keeps its width. */}
            <aside
              data-files-rail=""
              className="hidden rail:sticky rail:top-16 rail:block rail:self-start"
            >
              <FileList
                tree={tree}
                files={detail.files}
                placement={placement}
                className="max-h-[calc(100vh-var(--space-11))]"
              />
            </aside>
            <details
              data-files-disclosure=""
              className="rounded-card bw-hair border-rule bg-paper-2 rail:hidden"
            >
              <summary className="cursor-pointer px-3 py-2 text-base font-medium text-ink">
                Files ({detail.files.length})
              </summary>
              <FileList
                tree={tree}
                files={detail.files}
                placement={placement}
                className="max-h-96 rounded-none border-0"
              />
            </details>
            <div className="flex min-w-0 flex-col gap-3">
              {detail.files.map((file, index) => (
                <FileSection
                  key={file.path}
                  file={file}
                  index={index}
                  open={opens[index]}
                  placement={placement.files[file.path]}
                  layout={layout}
                  now={now}
                  newIds={newIds}
                  marks={tracked}
                  githubUrl={githubUrl}
                  skipUnseen={detail.files.length > SKIP_UNSEEN_ABOVE_FILES}
                />
              ))}
            </div>
          </div>
        </>
      )}
      {detail.threadsTruncated ? (
        <p className="m-0 text-xs text-muted">
          Showing the first part of the review threads. Open on GitHub for the
          rest.
        </p>
      ) : null}
      {placement.orphans.length > 0 ? (
        <section aria-labelledby="pr-orphan-threads">
          <h2
            id="pr-orphan-threads"
            className="m-0 mb-1 text-base font-bold text-ink"
          >
            Threads on files not in this diff
          </h2>
          {placement.orphans.map((thread) => (
            <div key={thread.id}>
              <p className="m-0 font-mono text-xs break-all text-muted">
                {visibleEscapes(thread.path)}
              </p>
              <ThreadBox thread={thread} now={now} newIds={newIds} />
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );

  return tracked ? (
    <ViewedProvider nodeId={detail.nodeId} initial={Object.keys(marks.viewed)}>
      {content}
    </ViewedProvider>
  ) : (
    content
  );
}
