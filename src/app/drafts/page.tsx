import Link from "next/link";
import { connection } from "next/server";
import { ClosedDrafts } from "@/components/sections/review/ClosedDrafts";
import { logSafe } from "@/server/log";
import { listClosedDrafts } from "@/server/review/lifecycle";

// Drafts kept read-only after their pull request was merged or closed (feature 007, spec FR-016). Each
// holds the comments I had not sent; they go when I discard them or 30 days after the PR closed.
export const instant = false;

export default async function DraftsPage() {
  await connection();
  const drafts = await listClosedDrafts().catch((error) => {
    logSafe("the closed drafts could not be listed", error);
    return null;
  });
  return (
    <main className="mx-auto flex w-full max-w-(--container) flex-col gap-4 px-4 py-4 md:px-6 lg:px-8">
      <Link
        href="/"
        className="w-fit text-sm text-ink-2 underline underline-offset-4"
      >
        Back to inbox
      </Link>
      <h1 className="m-0 text-xl">Drafts of closed pull requests</h1>
      <p className="m-0 max-w-prose text-sm text-muted">
        These pull requests were merged or closed with comments you had not
        sent. You can read and copy them here. They cannot be sent, and each
        goes when you discard it or 30 days after its pull request closed.
      </p>
      {drafts === null ? (
        <p
          role="alert"
          className="m-0 w-fit rounded-control bg-destructive-bg px-2 py-1 text-sm text-destructive"
        >
          The drafts could not be read. Check that the local database is
          running, then reload.
        </p>
      ) : (
        <ClosedDrafts drafts={drafts} />
      )}
    </main>
  );
}
