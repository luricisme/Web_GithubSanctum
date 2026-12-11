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
        "flex items-start gap-2 bw-hair px-3 py-2 text-sm",
        kind === "error" &&
          "border-destructive bg-destructive-bg text-destructive",
        kind === "success" &&
          "border-ci-passing bg-ci-passing-bg text-ci-passing",
        kind === "info" && "border-ink-rule bg-paper-2 text-ink",
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
