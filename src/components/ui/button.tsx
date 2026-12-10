import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Slot } from "radix-ui";

// Square, bordered, weight 800 (design.md, Controls). Focus ring comes from the global
// :focus-visible rule in globals.css, so no per-component ring classes.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-control bw-bar font-bold whitespace-nowrap transition-colors duration-(--duration-fast) ease-standard select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-accent bg-accent text-accent-ink hover:border-ink hover:bg-ink hover:text-paper",
        outline:
          "border-ink bg-transparent text-ink hover:bg-ink hover:text-paper",
        secondary: "border-ink-rule bg-paper-2 text-ink hover:border-ink",
        ghost: "border-transparent bg-transparent text-ink hover:bg-paper-2",
        destructive:
          "border-destructive bg-destructive-bg text-destructive hover:bg-destructive hover:text-paper",
        link: "border-transparent text-ink underline hover:text-accent",
      },
      size: {
        default: "h-10 gap-2 px-4 text-sm",
        xs: "h-6 gap-1 px-2 text-xs",
        sm: "h-8 gap-1.5 px-3 text-xs",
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
