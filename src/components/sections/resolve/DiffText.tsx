import { cn } from "@/lib/utils";

// A unified diff as text, one line per row. A line's kind is told by its first character, which stays visible
// (+ and -), and by a screen-reader word, never by colour alone. Headers are muted. Plain text: nothing in a diff
// is ever rendered as markup.
export function DiffText({
  diff,
  label,
  className,
}: {
  diff: string;
  label: string;
  className?: string;
}) {
  const lines = diff.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  return (
    <pre
      tabIndex={0}
      aria-label={label}
      className={cn(
        "m-0 max-h-72 max-w-full overflow-auto rounded-control bw-hair border-rule bg-paper font-mono text-xs",
        className,
      )}
    >
      {lines.map((line, index) => {
        const add = line.startsWith("+") && !line.startsWith("+++");
        const remove = line.startsWith("-") && !line.startsWith("---");
        const header =
          line.startsWith("diff --git") ||
          line.startsWith("@@") ||
          line.startsWith("---") ||
          line.startsWith("+++") ||
          line.startsWith("index ") ||
          line.startsWith("new file") ||
          line.startsWith("deleted file");
        return (
          <code
            key={index}
            className={cn(
              "block px-2 py-px whitespace-pre-wrap wrap-anywhere",
              add && "bg-diff-add-bg text-diff-add",
              remove && "bg-diff-remove-bg text-diff-remove",
              header && !add && !remove && "text-muted",
            )}
          >
            {add ? <span className="sr-only">Added: </span> : null}
            {remove ? <span className="sr-only">Removed: </span> : null}
            {line === "" ? " " : line}
          </code>
        );
      })}
    </pre>
  );
}
