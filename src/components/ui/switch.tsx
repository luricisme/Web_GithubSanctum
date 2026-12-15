import * as React from "react";
import { cn } from "@/lib/utils";

// A switch made from a native checkbox (role="switch"): the thumb's position shows the state, and
// the caller adds a text label. No script of its own.
function Switch({
  className,
  ...props
}: Omit<React.ComponentProps<"input">, "type" | "role">) {
  return (
    <input
      type="checkbox"
      role="switch"
      data-slot="switch"
      className={cn(
        "relative h-6 w-12 shrink-0 cursor-pointer appearance-none rounded-control bw-hair border-input bg-paper-3 transition-colors duration-(--duration-fast) ease-standard before:absolute before:top-0.5 before:left-0.5 before:block before:size-4 before:rounded-control before:bg-ink before:transition-transform before:duration-(--duration-fast) before:ease-standard checked:border-accent checked:bg-accent checked:before:translate-x-6 checked:before:bg-accent-ink disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Switch };
