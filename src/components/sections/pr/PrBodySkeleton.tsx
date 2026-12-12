import { Skeleton } from "@/components/ui/skeleton";

// Reserves about the height of a typical Conversation, so when the body arrives nothing below or
// above it moves (CLS). Static on purpose, like the inbox skeleton.
export function PrBodySkeleton() {
  return (
    <div aria-busy="true" className="flex min-h-96 flex-col gap-4 py-4">
      <p role="status" className="sr-only">
        Loading the pull request from GitHub
      </p>
      <Skeleton className="h-6 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="mt-4 h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}
