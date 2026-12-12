import {
  CheckIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  HourglassIcon,
  MinusIcon,
  XIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type {
  CiState,
  NewActivity,
  PrLabel,
  ReviewState,
} from "@/lib/inbox/schema";
import { describeNew, hasNew } from "@/lib/pr/new-items";

// State is never colour alone (FR-022): each badge has an icon shape and the text, inside a bordered pill.
const CI = {
  passing: { icon: CheckIcon, text: "Passing" },
  failing: { icon: XIcon, text: "Failing" },
  pending: { icon: ClockIcon, text: "Pending" },
  none: { icon: MinusIcon, text: "No checks" },
} as const;

const REVIEW = {
  approved: {
    icon: CircleCheckIcon,
    text: "Approved",
    variant: "review-approved",
  },
  changes_requested: {
    icon: CircleAlertIcon,
    text: "Changes requested",
    variant: "review-changes",
  },
  pending: {
    icon: HourglassIcon,
    text: "Review pending",
    variant: "review-pending",
  },
} as const;

const LABEL = {
  draft: { text: "Draft", variant: "label-draft" },
  new: { text: "New", variant: "label-new" },
  changed_since_my_review: {
    text: "New changes since my review",
    variant: "label-changed",
  },
} as const;

export function CiBadge({ state }: { state: CiState }) {
  const { icon: Icon, text } = CI[state];
  return (
    <Badge variant={`ci-${state}`}>
      <Icon aria-hidden="true" />
      <span className="sr-only">CI: </span>
      {text}
    </Badge>
  );
}

export function ReviewBadge({ state }: { state: ReviewState }) {
  const { icon: Icon, text, variant } = REVIEW[state];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      <span className="sr-only">Review: </span>
      {text}
    </Badge>
  );
}

export function LabelBadge({ label }: { label: PrLabel }) {
  const { text, variant } = LABEL[label];
  return <Badge variant={variant}>{text}</Badge>;
}

// What others did since I last opened this PR: the word "new" and the kinds with their counts, in
// words, so it never depends on colour. Nothing is drawn when nothing is new or the PR was never
// opened. The aria-label repeats it as a sentence. Uses `label-new`, the role design.md defines for
// "New": no reuse, so nothing to change after the T103 audit (2026-12-12).
export function NewBadge({ counts }: { counts: NewActivity }) {
  if (!hasNew(counts)) return null;
  const text = describeNew(counts);
  return (
    <Badge
      variant="label-new"
      data-new-badge=""
      aria-label={`New since you last opened it: ${text}`}
    >
      new: {text}
    </Badge>
  );
}
