import { CircleCheckIcon, CircleDotIcon, ClockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { threadState, type ReviewThread } from "@/lib/pr/schema";

// One word and an icon for the state of a thread, never colour alone. The colour roles are a reuse
// recorded for `/hallmark audit` (plan.md, III): Unresolved takes `label-changed`, Resolved takes
// `ci-none` and Outdated takes `ci-pending`; design.md defines those roles for other meanings.
const STATE = {
  unresolved: {
    icon: CircleDotIcon,
    text: "Unresolved",
    variant: "label-changed",
  },
  resolved: { icon: CircleCheckIcon, text: "Resolved", variant: "ci-none" },
  outdated: { icon: ClockIcon, text: "Outdated", variant: "ci-pending" },
} as const;

export function ThreadState({
  thread,
}: {
  thread: Pick<ReviewThread, "isResolved" | "isOutdated">;
}) {
  const { icon: Icon, text, variant } = STATE[threadState(thread)];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      <span className="sr-only">Thread: </span>
      {text}
    </Badge>
  );
}

export const stateWord = (
  thread: Pick<ReviewThread, "isResolved" | "isOutdated">,
) => STATE[threadState(thread)].text;
