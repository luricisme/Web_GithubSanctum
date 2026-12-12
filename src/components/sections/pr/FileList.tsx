import { fileDomId } from "@/lib/pr/dom";
import type { ChangedFile } from "@/lib/pr/schema";
import type { Placement } from "@/lib/pr/threads";
import { FileLink } from "./FileLink";
import { CHANGE_WORD, filePathLabel, threadCountOf } from "./FileSection";

// Every file as a link to its section, with the change type, the counts and the thread count.
// A long list scrolls inside its own box.
export function FileList({
  files,
  placement,
}: {
  files: readonly ChangedFile[];
  placement: Placement;
}) {
  return (
    <nav aria-label="Changed files">
      <ul
        tabIndex={0}
        className="m-0 max-h-64 list-none overflow-y-auto bw-hair border-rule p-0"
      >
        {files.map((file, index) => {
          const threads = threadCountOf(placement.files[file.path]);
          return (
            <li
              key={file.path}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 bw-b-hair border-b-rule px-3 py-1 text-sm last:border-b-0"
            >
              <span className="min-w-0 flex-1">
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
              <span className="text-xs whitespace-nowrap">
                <span className="text-diff-add">+{file.additions}</span>{" "}
                <span className="text-diff-remove">
                  &minus;{file.deletions}
                </span>
              </span>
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
