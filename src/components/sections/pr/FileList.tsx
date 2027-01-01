import {
  ChevronRightIcon,
  MessageSquareIcon,
  SquareArrowRightIcon,
  SquareDotIcon,
  SquareMinusIcon,
  SquarePlusIcon,
} from "lucide-react";
import { fileDomId } from "@/lib/pr/dom";
import type { ChangedFile } from "@/lib/pr/schema";
import { visibleEscapes } from "@/lib/pr/text";
import type { Placement } from "@/lib/pr/threads";
import type { TreeNode } from "@/lib/pr/tree";
import { cn } from "@/lib/utils";
import { FileLink } from "./FileLink";
import { CHANGE_WORD, filePathLabel, threadCountOf } from "./FileSection";

const CHANGE_ICON = {
  added: SquarePlusIcon,
  modified: SquareDotIcon,
  deleted: SquareMinusIcon,
  renamed: SquareArrowRightIcon,
} as const;

// The changed files as a folder tree (feature 015, FR-005). A folder is a native <details>, so it opens and
// closes with the keyboard and without a script. A long tree scrolls inside its own box.
export function FileList({
  tree,
  files,
  placement,
  className,
}: {
  tree: readonly TreeNode[];
  files: readonly ChangedFile[];
  placement: Placement;
  className?: string;
}) {
  return (
    <nav aria-label="Changed files">
      <div
        tabIndex={0}
        role="group"
        aria-label="File tree"
        data-file-tree=""
        className={cn(
          "max-h-64 overflow-y-auto rounded-card bw-hair border-rule bg-paper-2 p-1 font-mono text-sm",
          className,
        )}
      >
        <Nodes nodes={tree} files={files} placement={placement} />
      </div>
    </nav>
  );
}

function Nodes({
  nodes,
  files,
  placement,
}: {
  nodes: readonly TreeNode[];
  files: readonly ChangedFile[];
  placement: Placement;
}) {
  return (
    <ul className="m-0 list-none p-0">
      {nodes.map((node) => {
        if (node.kind === "folder")
          return (
            <li key={`folder:${node.path}`}>
              <details open className="group/folder">
                <summary
                  title={visibleEscapes(node.path)}
                  className="flex h-8 cursor-pointer list-none items-center gap-1 rounded-control px-1 text-ink hover:bg-paper-3"
                >
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-4 shrink-0 group-open/folder:rotate-90"
                  />
                  <span className="min-w-0 truncate">
                    {visibleEscapes(node.name)}
                  </span>
                </summary>
                <div className="pl-3">
                  <Nodes
                    nodes={node.children}
                    files={files}
                    placement={placement}
                  />
                </div>
              </details>
            </li>
          );
        const file = files[node.index];
        const threads = threadCountOf(placement.files[file.path]);
        const Icon = CHANGE_ICON[file.changeType];
        return (
          <li key={file.path}>
            <FileLink
              href={`#${fileDomId(node.index)}`}
              title={filePathLabel(file)}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span className="sr-only">{CHANGE_WORD[file.changeType]} </span>
              <span className="min-w-0 grow truncate">
                {visibleEscapes(node.name)}
              </span>
              {threads > 0 ? (
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted tabular">
                  <MessageSquareIcon aria-hidden="true" className="size-3.5" />
                  {threads}
                  <span className="sr-only">
                    {threads === 1 ? " thread" : " threads"}
                  </span>
                </span>
              ) : null}
            </FileLink>
          </li>
        );
      })}
    </ul>
  );
}
