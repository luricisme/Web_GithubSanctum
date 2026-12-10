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
import type { CiState, PrLabel, ReviewState } from "@/lib/inbox/schema";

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
