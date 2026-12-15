import { connection } from "next/server";
import { InboxScreen } from "@/components/sections/inbox/InboxScreen";
import { parseInboxQuery } from "@/lib/inbox/query-string";
import { parseNotice, parseState } from "@/lib/inbox/state";
import { loadInboxView } from "@/server/inbox/view";
import { logSafe } from "@/server/log";
import { countClosedDrafts } from "@/server/review/lifecycle";

// The address picks the inbox state and the page reads the stored data on the server, so it renders
// per request and sends the real screen in its first HTML (a blocking route). Streaming a loading
// shell first made the largest contentful paint wait for the swap.
export const instant = false;

// ?state=<name> forces one inbox state and ?notice=<name> one notice so each can be reviewed
// (contracts/inbox-states.md). Awaiting searchParams first makes everything after it request-time,
// so the clock and the database are only read when a request arrives.
export default async function Home({ searchParams }: PageProps<"/">) {
  // searchParams alone does not make the dev prerender wait for a request; connection() does.
  await connection();
  const params = await searchParams;
  const view = await loadInboxView(
    parseState(params.state),
    parseNotice(params.notice),
  );
  // Drafts kept read-only after their PR closed (feature 007); without a database there are none to show.
  const closedDrafts = await countClosedDrafts().catch((error) => {
    logSafe("the closed drafts could not be counted", error);
    return 0;
  });
  return (
    <main className="mx-auto w-full max-w-(--container) px-4 py-4 md:px-6 lg:px-8">
      <InboxScreen
        view={view}
        initialQuery={parseInboxQuery(params)}
        closedDrafts={closedDrafts}
      />
    </main>
  );
}
