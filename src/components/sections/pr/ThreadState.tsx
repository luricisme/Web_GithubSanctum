import {
  CheckIcon,
  CircleCheckIcon,
  CircleDotIcon,
  ClockIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { threadState, type ReviewThread } from "@/lib/pr/schema";

// One word and an icon for the state of a thread, never colour alone. The colour roles are a reuse:
// Unresolved takes `ci-pending` (pastel butter, as the spec asks for pending and unresolved), Resolved
// takes `ci-passing` (pastel green) and Outdated takes `ci-none` (pastel grey); design.md defines those
// roles for other meanings. The meaning is the word and the icon, the colour only backs it up; every
// pair passes check:contrast in both themes. If design.md ever gives the thread states their own roles,
// change only this table.
const STATE = {
  unresolved: {
    icon: CircleDotIcon,
    text: "Unresolved",
    variant: "ci-pending",
  },
  resolved: { icon: CircleCheckIcon, text: "Resolved", variant: "ci-passing" },
  outdated: { icon: ClockIcon, text: "Outdated", variant: "ci-none" },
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

// The same words for a panel entry, which also has "Done" for a general comment marked done.
const ENTRY_STATE = {
  ...STATE,
  done: { icon: CheckIcon, text: "Done", variant: "source-mine" },
} as const;

export function StateBadge({ state }: { state: keyof typeof ENTRY_STATE }) {
  const { icon: Icon, text, variant } = ENTRY_STATE[state];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {text}
    </Badge>
  );
}
