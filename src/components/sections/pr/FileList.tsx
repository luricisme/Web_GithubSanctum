import { fileDomId } from "@/lib/pr/dom";
import type { ChangedFile } from "@/lib/pr/schema";
import type { Placement } from "@/lib/pr/threads";
import { cn } from "@/lib/utils";
import { FileLink } from "./FileLink";
import { LineCounts } from "./LineCounts";
import { CHANGE_WORD, filePathLabel, threadCountOf } from "./FileSection";

// Every file as a link to its section, with the change type, the counts and the thread count.
// A long list scrolls inside its own box.
export function FileList({
  files,
  placement,
  className,
}: {
  files: readonly ChangedFile[];
  placement: Placement;
  className?: string;
}) {
  return (
    <nav aria-label="Changed files">
      <ul
        tabIndex={0}
        className={cn(
          "m-0 max-h-64 list-none overflow-y-auto rounded-card bw-hair border-rule bg-paper-2 p-0",
          className,
        )}
      >
        {files.map((file, index) => {
          const threads = threadCountOf(placement.files[file.path]);
          return (
            <li
              key={file.path}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 bw-b-hair border-b-rule px-3 py-1 text-sm last:border-b-0"
            >
              {/* The path takes the whole first line, so a narrow rail does not squeeze it to a few letters. */}
              <span className="min-w-0 basis-full">
                <FileLink
                  href={`#${fileDomId(index)}`}
                  title={filePathLabel(file)}
                >
                  {filePathLabel(file)}
                </FileLink>
              </span>
              <span className="text-xs text-muted">
                {CHANGE_WORD[file.changeType]}
              </span>
              <LineCounts
                additions={file.additions}
                deletions={file.deletions}
              />
              {threads > 0 ? (
                <span className="text-xs text-muted">
                  {threads} {threads === 1 ? "thread" : "threads"}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
