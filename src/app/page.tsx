import { InboxScreen } from "@/components/sections/inbox/InboxScreen";
import { parseState } from "@/lib/inbox/state";

// The address picks the inbox state, so the page renders per request and sends the real screen
// in its first HTML (a blocking route). Streaming a loading shell first made the largest
// contentful paint wait for the swap.
export const instant = false;

// ?state=<name> forces one inbox state so each can be reviewed (contracts/inbox-states.md).
export default async function Home({ searchParams }: PageProps<"/">) {
  const { state } = await searchParams;
  return (
    <main className="mx-auto w-full max-w-(--container) px-4 py-4 md:px-6 lg:px-8">
      <InboxScreen forcedState={parseState(state)} />
    </main>
  );
}
