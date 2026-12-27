import { Badge } from "@/components/ui/badge";
import type { CombinedFileView } from "@/lib/resolve/actions";
import { DiffText } from "./DiffText";

// Everything the commit would contain, file by file, each marked as the AI's or made by hand (spec FR-009).
// Plain text with a visible + or - on every changed line; nothing here changes anything.
export function CombinedDiff({ files }: { files: CombinedFileView[] }) {
  if (files.length === 0)
    return (
      <p className="m-0 text-sm text-muted">No changes in the worktree.</p>
    );
  return (
    <ul
      className="m-0 flex list-none flex-col gap-3 p-0"
      data-testid="combined-diff"
    >
      {files.map((file) => (
        <li key={file.path} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <code className="font-mono text-sm break-all">{file.path}</code>
            <Badge variant={file.source === "ai" ? "source-ai" : "source-mine"}>
              {file.source === "ai" ? "AI proposal" : "Made by hand"}
            </Badge>
            <span className="text-xs text-muted">
              +{file.added} −{file.removed}
            </span>
          </div>
          <DiffText diff={file.diff} label={`Changes to ${file.path}`} />
        </li>
      ))}
    </ul>
  );
}
