import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Slot } from "radix-ui";

// Rounded, one hairline, weight 500 (design.md, Controls). Focus ring comes from the global
// :focus-visible rule in globals.css, so no per-component ring classes.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-control bw-hair font-medium whitespace-nowrap transition-colors duration-(--duration-fast) ease-standard select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-accent bg-accent text-accent-ink hover:border-ink-2 hover:bg-ink-2",
        outline:
          "border-input bg-paper-3 text-ink shadow-soft hover:bg-paper-2",
        secondary:
          "border-input bg-paper-3 text-ink shadow-soft hover:bg-paper-2",
        ghost: "border-transparent bg-transparent text-ink hover:bg-paper-2",
        destructive:
          "border-input bg-destructive-bg text-destructive hover:border-ink",
        link: "border-transparent text-ink underline hover:text-ink-2",
      },
      size: {
        default: "h-10 gap-2 px-4 text-sm",
        xs: "h-7 gap-1 px-2 text-sm",
        sm: "h-8 gap-1.5 px-3 text-sm",
        lg: "h-12 gap-2 px-5 text-base",
        icon: "size-10",
        "icon-xs": "size-6",
        "icon-sm": "size-8",
        "icon-lg": "size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : "button";

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
