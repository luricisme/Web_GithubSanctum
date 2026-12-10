import { cn } from "@/lib/utils";

// Static on purpose: Wayfind keeps still, and a static block has no animation to turn off under
// prefers-reduced-motion. The loading state sets aria-busy on the list.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("rounded-control bg-paper-3", className)}
      {...props}
    />
  );
}

export { Skeleton };
