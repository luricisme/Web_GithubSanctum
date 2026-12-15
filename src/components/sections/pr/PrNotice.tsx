import { AlertTriangleIcon, InfoIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { RefreshDetail } from "./RefreshDetail";

type Props =
  | {
      // The live load failed and an old copy is on screen.
      kind: "stored";
      text: string;
      retryInMs: number | null;
    }
  | {
      // The load worked but part of it could not be read.
      kind: "partial";
      text: string;
    };

// Same roles and colours as the inbox FetchNotice: --color-ci-pending* for "this is old" and
// --color-label-changed* for "some of it is missing". The meaning is in the words and the icon,
// never in the colour alone.
export function PrNotice(props: Props) {
  const informational = props.kind === "partial";
  const Icon = informational ? InfoIcon : AlertTriangleIcon;
  return (
    <div
      role="status"
      data-pr-notice={props.kind}
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bw-hair px-3 py-2 text-sm [--color-focus:var(--color-on-pastel)]",
        informational
          ? "border-label-changed bg-label-changed-bg text-label-changed"
          : "border-ci-pending bg-ci-pending-bg text-ci-pending",
      )}
    >
      <p className="m-0 flex min-w-0 items-start gap-2">
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>{props.text}</span>
      </p>
      {props.kind === "stored" ? (
        <div className="flex items-center gap-2">
          <RefreshDetail variant="retry" retryInMs={props.retryInMs} />
        </div>
      ) : null}
    </div>
  );
}
