import * as React from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// A native select, styled with tokens: rounded, a 1px control border at 3:1, a soft shadow. Native is lighter than a Radix select
// (about 100 ms less main-thread time on a throttled phone), works with every keyboard and
// screen reader, and gives mobile its own picker. Label it with a <label htmlFor>.
// The arrow is ours: the browser pins its own to the right edge and ignores the padding.
// className sizes the wrapper.
function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <span className={cn("relative inline-flex h-10", className)}>
      <select
        data-slot="select"
        className="peer w-full min-w-0 appearance-none rounded-control bw-hair border-input bg-paper-3 pr-9 pl-3 text-sm shadow-soft text-ink transition-colors duration-(--duration-fast) ease-standard disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-ink"
        {...props}
      />
      <ChevronDownIcon
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-3 my-auto size-4 text-ink peer-disabled:opacity-50"
      />
    </span>
  );
}

export { Select };
