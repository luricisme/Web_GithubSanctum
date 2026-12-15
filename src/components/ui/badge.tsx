import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Slot } from "radix-ui";

// Every variant keeps a visible border so a badge survives forced-colors mode; the role colours
// are tokens. State is never colour alone: callers add an icon and the text (design.md, Roles).
const badgeVariants = cva(
  "inline-flex h-7 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-pill bw-hair px-2.5 text-xs font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3.5",
  {
    variants: {
      variant: {
        default: "border-ink bg-ink text-paper",
        secondary: "border-transparent bg-paper-2 text-ink",
        destructive: "border-transparent bg-destructive-bg text-destructive",
        outline: "border-input bg-transparent text-ink",
        "source-github":
          "border-transparent bg-source-github-bg text-source-github",
        "source-ai": "border-transparent bg-source-ai-bg text-source-ai",
        "source-mine": "border-transparent bg-source-mine-bg text-source-mine",
        "ci-passing": "border-transparent bg-ci-passing-bg text-ci-passing",
        "ci-failing": "border-transparent bg-ci-failing-bg text-ci-failing",
        "ci-pending": "border-transparent bg-ci-pending-bg text-ci-pending",
        "ci-none": "border-transparent bg-ci-none-bg text-ci-none",
        "review-approved":
          "border-transparent bg-review-approved-bg text-review-approved",
        "review-changes":
          "border-transparent bg-review-changes-bg text-review-changes",
        "review-pending":
          "border-transparent bg-review-pending-bg text-review-pending",
        "label-draft": "border-transparent bg-label-draft-bg text-label-draft",
        "label-new": "border-transparent bg-label-new-bg text-label-new",
        "label-changed":
          "border-transparent bg-label-changed-bg text-label-changed",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span";

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
