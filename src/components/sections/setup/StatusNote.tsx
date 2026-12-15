import { AlertCircleIcon, CheckCircle2Icon, InfoIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type Kind = "success" | "info" | "error";

// The inline result of a check or a save. Always an icon plus text, never colour alone; errors use
// role="alert", everything else role="status" so assistive technology announces the change.
export function StatusNote({
  kind = "info",
  children,
}: {
  kind?: Kind;
  children: ReactNode;
}) {
  const Icon =
    kind === "error"
      ? AlertCircleIcon
      : kind === "success"
        ? CheckCircle2Icon
        : InfoIcon;
  return (
    <p
      role={kind === "error" ? "alert" : "status"}
      className={cn(
        // A link inside a note takes the note's own text colour: near-black on its pastel, in both themes.
        "flex items-start gap-2 rounded-control bw-hair px-3 py-2 text-sm [&_a]:text-inherit",
        // The ring is drawn on the note's pastel, so it is near-black there in both themes.
        kind !== "info" && "[--color-focus:var(--color-on-pastel)]",
        kind === "error" &&
          "border-transparent bg-destructive-bg text-destructive",
        kind === "success" &&
          "border-transparent bg-ci-passing-bg text-ci-passing",
        kind === "info" && "border-rule bg-paper-2 text-ink",
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
