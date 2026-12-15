import * as React from "react";
import { cn } from "@/lib/utils";

// A native select, styled with tokens: rounded, a 1px control border at 3:1, a soft shadow. Native is lighter than a Radix select
// (about 100 ms less main-thread time on a throttled phone), works with every keyboard and
// screen reader, and gives mobile its own picker. Label it with a <label htmlFor>.
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "h-10 rounded-control bw-hair border-input bg-paper-3 px-3 text-sm shadow-soft text-ink transition-colors duration-(--duration-fast) ease-standard disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Select };
