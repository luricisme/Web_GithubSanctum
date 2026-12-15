import * as React from "react";
import { cn } from "@/lib/utils";

// shadcn's Textarea, written by hand on Input's tokens (the shadcn CLI could not be reached).
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "min-h-20 w-full min-w-0 rounded-control bw-hair border-input bg-paper-3 px-3 py-2 text-sm text-ink transition-colors duration-(--duration-fast) ease-standard placeholder:text-muted disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
