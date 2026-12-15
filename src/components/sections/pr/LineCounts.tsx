import { cn } from "@/lib/utils";

// Lines added and removed as two small pastel chips, with the sign in the text: green for added, pink
// for removed, near-black text on both. Never coloured text (feature 008, specs/008-design-refresh/
// contracts/tokens.md "No coloured text"). `format` lets a caller group thousands.
export function LineCounts({
  additions,
  deletions,
  format = String,
  className,
}: {
  additions: number;
  deletions: number;
  format?: (n: number) => string;
  className?: string;
}) {
  const chip =
    "inline-flex h-6 items-center rounded-pill px-2 text-xs font-medium whitespace-nowrap text-on-pastel tabular";
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1", className)}>
      <span className={cn(chip, "bg-pastel-green")}>+{format(additions)}</span>
      <span className={cn(chip, "bg-pastel-pink")}>
        &minus;{format(deletions)}
      </span>
    </span>
  );
}
