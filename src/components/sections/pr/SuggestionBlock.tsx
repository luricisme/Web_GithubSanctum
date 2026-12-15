import { cn } from "@/lib/utils";

type Props = { removed: string[]; added: string[] };

// A review suggestion: what would change, as text. There is no apply control on purpose
// (spec FR-008): the app never writes to GitHub or to a checkout.
export function SuggestionBlock({ removed, added }: Props) {
  return (
    <figure className="my-2 overflow-hidden rounded-control bw-hair border-rule">
      <figcaption className="bg-paper-2 px-3 py-1 text-xs font-bold text-ink">
        Suggested change
      </figcaption>
      <pre className="m-0 overflow-x-auto font-mono text-sm">
        {removed.map((line, index) => (
          <Line key={`r${index}`} sign="-" kind="remove" text={line} />
        ))}
        {added.map((line, index) => (
          <Line key={`a${index}`} sign="+" kind="add" text={line} />
        ))}
        {added.length === 0 ? (
          <span className="block px-3 py-0.5 text-muted">
            (the lines are removed)
          </span>
        ) : null}
      </pre>
    </figure>
  );
}

function Line({
  sign,
  kind,
  text,
}: {
  sign: "+" | "-";
  kind: "add" | "remove";
  text: string;
}) {
  return (
    <code
      className={cn(
        "block px-3 py-0.5 font-mono whitespace-pre-wrap wrap-anywhere",
        kind === "add"
          ? "bg-diff-add-bg text-diff-add"
          : "bg-diff-remove-bg text-diff-remove",
      )}
    >
      <span className="sr-only">
        {kind === "add" ? "Added: " : "Removed: "}
      </span>
      <span aria-hidden="true">{sign} </span>
      {text}
    </code>
  );
}
