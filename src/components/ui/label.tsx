import * as React from "react";
import { cn } from "@/lib/utils";

// A native <label>, shadcn-style: a visible text label tied to its control with htmlFor, token
// classes only. No Radix wrapper is needed because it adds no behaviour a native label lacks.
function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "text-sm font-medium text-ink select-none has-disabled:cursor-not-allowed has-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Label };
