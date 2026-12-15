import {
  AlertCircleIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
} from "lucide-react";
import type { ReactNode } from "react";
import type { RowText, Tone } from "@/lib/connections/github-status";
import { cn } from "@/lib/utils";

// A status is words and an icon on the pastel of its own role: near-black text is only ever set on
// the fill that belongs to it.
const TONE: Record<Tone, { icon: typeof CheckCircle2Icon; className: string }> =
  {
    ok: {
      icon: CheckCircle2Icon,
      className: "bg-ci-passing-bg text-ci-passing",
    },
    attention: {
      icon: AlertTriangleIcon,
      className: "bg-ci-pending-bg text-ci-pending",
    },
    error: {
      icon: AlertCircleIcon,
      className: "bg-destructive-bg text-destructive",
    },
  };

// One row of the Connections section: the name, the status in words with an icon (never colour
// alone), one sentence, and the fix when the row is not ready.
export function ConnectionRow({
  title,
  text,
  children,
}: {
  title: string;
  text: RowText;
  children?: ReactNode;
}) {
  const { icon: Icon, className } = TONE[text.tone];
  const id = `connection-${title.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section
      aria-labelledby={id}
      data-connection-row
      className="grid gap-1 bw-b-hair py-3 sm:grid-cols-[10rem_1fr] sm:gap-4"
    >
      <h2 id={id} className="m-0 text-sm font-bold">
        {title}
      </h2>
      <div className="flex min-w-0 flex-col gap-1">
        <p
          className={cn(
            "m-0 flex w-fit items-start gap-2 rounded-control px-2 py-1 text-sm font-medium",
            className,
          )}
        >
          <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{text.word}</span>
        </p>
        <p className="m-0 text-sm text-ink-2">{text.detail}</p>
        {text.fix ? <p className="m-0 text-sm text-ink">{text.fix}</p> : null}
        {children}
      </div>
    </section>
  );
}

// Reserves the final height of a row while its check runs, so the page does not shift.
export function ConnectionSkeleton({ title }: { title: string }) {
  return (
    <section
      aria-busy="true"
      data-connection-pending
      className="grid min-h-24 gap-1 bw-b-hair py-3 sm:grid-cols-[10rem_1fr] sm:gap-4"
    >
      <h2 className="m-0 text-sm font-bold">{title}</h2>
      <p className="m-0 text-sm text-muted">Checking…</p>
    </section>
  );
}
