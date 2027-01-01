import { Suspense } from "react";
import { connection } from "next/server";
import { PrBodySkeleton } from "@/components/sections/pr/PrBodySkeleton";
import { PrFrame } from "@/components/sections/pr/PrFrame";
import { ConversationView } from "@/components/sections/pr/ConversationView";
import { DoneProvider } from "@/components/sections/pr/DoneToggle";
import { AiRunPanel } from "@/components/sections/review/AiRunPanel";
import { DraftProvider } from "@/components/sections/review/DraftProvider";
import { ResolvePanel } from "@/components/sections/resolve/ResolvePanel";
import { ResolveProvider } from "@/components/sections/resolve/ResolveProvider";
import { ShortcutHelp } from "@/components/sections/review/ShortcutHelp";
import { SubmitDialog } from "@/components/sections/review/SubmitDialog";
import { FilesView } from "@/components/sections/pr/FilesView";
import { PrHeader, type PrHeaderData } from "@/components/sections/pr/PrHeader";
import { OpenTracker } from "@/components/sections/pr/OpenTracker";
import { LoadedLine } from "@/components/sections/pr/LoadedLine";
import { PrNotice } from "@/components/sections/pr/PrNotice";
import { RefreshDetail } from "@/components/sections/pr/RefreshDetail";
import { PrState } from "@/components/sections/pr/PrState";
import { ThreadPanel } from "@/components/sections/pr/ThreadPanel";
import {
  CI_STATES,
  REVIEW_STATES,
  type CiState,
  type ReviewState,
} from "@/lib/inbox/schema";
import {
  storedCopyNotice,
  nextStepFor,
  sentenceFor,
} from "@/lib/inbox/messages";
import { formatExactDate } from "@/lib/inbox/format";
import { parsePrAddress, type PrRef } from "@/lib/pr/address";
import { newItemIds } from "@/lib/pr/new-items";
import {
  buildPanelEntries,
  defaultFilter,
  unresolvedThreadCount,
} from "@/lib/pr/panel";
import type { PrDetail, PrPageResult } from "@/lib/pr/schema";
import { diffLayoutSchema, type DiffLayout } from "@/lib/settings/schema";
import { now as clockNow } from "@/server/clock";
import { logSafe } from "@/server/log";
import { loadPrPage, readStoredPr, type StoredPr } from "@/server/pr/load";
import { syncPendingForPage } from "@/server/review/pending-sync";
import { liveFactsFrom } from "@/lib/review/staleness";
import { getDraft } from "@/server/review/store";
import type { DraftView } from "@/lib/review/schema";
import { getSettings } from "@/server/settings/store";

type Props = PageProps<"/pr/[owner]/[repo]/[number]">;
type Back = string | string[] | undefined;

// Everything depends on the request (address, database, clock), so the route is blocking, as `/`
// is: the header is in the first HTML and the body streams in behind it inside <Suspense>.
export const instant = false;

// How long a rate limit still lasts by the server's clock, so the browser never compares its own.
const retryInMs = (retryAt: string | null, now: Date): number | null =>
  retryAt ? Math.max(0, new Date(retryAt).getTime() - now.getTime()) : null;

const oneOf = <T extends string>(
  values: readonly T[],
  value: string,
  fallback: T,
): T => values.find((candidate) => candidate === value) ?? fallback;

const headerFromStored = (stored: StoredPr): PrHeaderData => ({
  title: stored.title,
  owner: stored.owner,
  repo: stored.repo,
  number: stored.number,
  head: stored.headRef,
  base: stored.baseRef,
  isDraft: stored.isDraft,
  ci: oneOf<CiState>(CI_STATES, stored.ciState, "none"),
  review: oneOf<ReviewState>(REVIEW_STATES, stored.reviewState, "pending"),
  url: stored.url,
});

const headerFromDetail = (detail: PrDetail): PrHeaderData => ({
  title: detail.title,
  owner: detail.owner,
  repo: detail.repo,
  number: detail.number,
  head: detail.head,
  base: detail.base,
  isDraft: detail.isDraft,
  ci: detail.ci,
  review: detail.review,
  url: detail.url,
});

// The page's own width is on its blocks, not on <main>, so "Files changed" can use the whole window while the rest
// keeps its place (feature 015, FR-004; `.pr-page` in globals.css).
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="pr-page flex w-full flex-col gap-4 px-4 py-4 md:px-6 lg:px-8">
      {children}
    </main>
  );
}

// The title and the status are in the first HTML, from the stored inbox row; only the body waits
// for GitHub (research R3). A pull request that is not stored has no row to show first, so the
// whole page waits for the live load.
export default async function PrPage({ params, searchParams }: Props) {
  // Request-time data, as on `/`: the clock and the database are read when a request arrives.
  await connection();
  const [address, query] = await Promise.all([params, searchParams]);
  const back: Back = query.back;
  const ref = parsePrAddress(address);
  if (!ref) {
    return (
      <Shell>
        <PrState kind="invalid_address" back={back} />
      </Shell>
    );
  }
  const tab = typeof query.tab === "string" ? query.tab : "conversation";
  // ?layout= shows one layout for this address only, so each can be reviewed without saving it.
  const forced = diffLayoutSchema.safeParse(query.layout);
  const forcedLayout = forced.success ? forced.data : null;

  const loading = loadPrPage(ref);
  const stored = await readStoredPr(ref);
  if (!stored) {
    const result = await loading;
    return (
      <Shell>
        {result.result === "ready" || result.result === "ready_stored" ? (
          <PrHeader data={headerFromDetail(result.detail)} back={back} />
        ) : null}
        <Body
          result={result}
          back={back}
          tab={tab}
          forcedLayout={forcedLayout}
          headed={false}
        />
      </Shell>
    );
  }
  return (
    <Shell>
      <PrHeader data={headerFromStored(stored)} back={back} />
      <Suspense fallback={<PrBodySkeleton />}>
        <LoadedBody
          loading={loading}
          back={back}
          tab={tab}
          forcedLayout={forcedLayout}
        />
      </Suspense>
    </Shell>
  );
}

async function LoadedBody({
  loading,
  back,
  tab,
  forcedLayout,
}: {
  loading: Promise<PrPageResult>;
  back: Back;
  tab: string;
  forcedLayout: DiffLayout | null;
}) {
  return (
    <Body
      result={await loading}
      back={back}
      tab={tab}
      forcedLayout={forcedLayout}
      headed
    />
  );
}

// The saved layout; without a database the page still reads, in the default one.
async function readLayout(): Promise<DiffLayout> {
  try {
    return (await getSettings()).settings.diffLayout;
  } catch (error) {
    logSafe("the diff layout could not be read", error);
    return "unified";
  }
}

// The local draft review of this PR (feature 007); without a database the page still reads, with none.
async function readDraft(
  nodeId: string,
  pending: { ref: PrRef; viewerLogin: string } | null,
  detail: PrDetail,
): Promise<DraftView | null> {
  try {
    // A pending review of mine on GitHub is brought into the draft first (feature 007, US4).
    if (pending)
      await syncPendingForPage(nodeId, pending.ref, pending.viewerLogin);
    // Which comments were made against an older head, and which have no line in the current diff: both
    // come from the diff this page just loaded (feature 007, research R5), never from the stored draft.
    return await getDraft(
      nodeId,
      liveFactsFrom(
        detail.headOid,
        detail.files.map((file) => ({
          path: file.path,
          previousPath: file.previousPath,
          changeType: file.changeType,
          patch: file.diff.kind === "text" ? file.diff.patch : null,
        })),
      ),
    );
  } catch (error) {
    logSafe("the review draft could not be read", error);
    return null;
  }
}

async function Body({
  result,
  back,
  tab,
  forcedLayout,
  headed,
}: {
  result: PrPageResult;
  back: Back;
  tab: string;
  forcedLayout: DiffLayout | null;
  headed: boolean;
}) {
  const level = headed ? 2 : 1;
  switch (result.result) {
    case "ready":
    case "ready_stored": {
      const now = clockNow();
      const layout = forcedLayout ?? (await readLayout());
      // Only live data of a PR I did not write: a stored copy cannot ask GitHub, and my own PR has none.
      const draft = await readDraft(
        result.detail.nodeId,
        result.result === "ready" &&
          result.detail.author.toLowerCase() !==
            result.detail.viewerLogin.toLowerCase()
          ? {
              ref: {
                owner: result.detail.owner,
                repo: result.detail.repo,
                number: result.detail.number,
              },
              viewerLogin: result.detail.viewerLogin,
            }
          : null,
        result.detail,
      );
      // A pull request that is in the inbox can hold marks; one that is not cannot (research R12).
      const tracked = result.result === "ready_stored" || result.tracked;
      // Items that came after my previous visit, from somebody else, carry **New** (FR-019).
      const newIds = newItemIds(result.detail, result.marksSince);
      const frame = (
        <PrFrame
          initialTab={tab}
          panel={
            <ThreadPanel
              entries={buildPanelEntries(
                result.detail,
                result.marks.done,
                newIds,
              )}
              initialFilter={defaultFilter(result.list)}
              unresolvedThreads={unresolvedThreadCount(result.detail.threads)}
            />
          }
          views={[
            {
              value: "conversation",
              label: "Conversation",
              content: (
                <ConversationView
                  detail={result.detail}
                  now={now}
                  tracked={tracked}
                  newIds={newIds}
                />
              ),
            },
            {
              value: "files",
              label: `Files changed (${result.detail.totals.files})`,
              content: (
                <FilesView
                  detail={result.detail}
                  marks={result.marks}
                  tracked={tracked}
                  layout={layout}
                  now={now}
                  newIds={newIds}
                />
              ),
            },
          ]}
        />
      );
      const partialCode =
        result.result === "ready" ? result.partial[0] : undefined;
      return (
        <>
          {result.result === "ready_stored" ? (
            <PrNotice
              kind="stored"
              text={storedCopyNotice(
                result.reason,
                formatExactDate(new Date(result.detail.loadedAt)),
                result.retryAt
                  ? formatExactDate(new Date(result.retryAt))
                  : undefined,
              )}
              retryInMs={retryInMs(result.retryAt, now)}
            />
          ) : null}
          {partialCode ? (
            <PrNotice
              kind="partial"
              text={`${sentenceFor(partialCode)} ${nextStepFor(partialCode)}`}
            />
          ) : null}
          {/* Only live data of a PR in the inbox is an opening: an old stored copy is not. */}
          {result.result === "ready" && result.tracked ? (
            <OpenTracker
              nodeId={result.detail.nodeId}
              loadedAt={result.detail.loadedAt}
            />
          ) : null}
          <DraftProvider
            initial={draft}
            headOid={result.detail.headOid}
            canAdd={
              result.detail.author.toLowerCase() !==
                result.detail.viewerLogin.toLowerCase() &&
              (draft === null || draft.state === "open")
            }
            pr={{
              nodeId: result.detail.nodeId,
              owner: result.detail.owner,
              repo: result.detail.repo,
              number: result.detail.number,
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <LoadedLine loadedAt={result.detail.loadedAt} />
              <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                <RefreshDetail variant="refresh" />
                <ShortcutHelp />
                <SubmitDialog />
              </div>
            </div>
            <ResolveProvider
              pr={{
                nodeId: result.detail.nodeId,
                owner: result.detail.owner,
                repo: result.detail.repo,
                number: result.detail.number,
              }}
              // Feature 009: live data of a pull request I wrote; a stored copy cannot ask GitHub.
              enabled={
                result.result === "ready" &&
                result.detail.author.toLowerCase() ===
                  result.detail.viewerLogin.toLowerCase()
              }
            >
              <AiRunPanel
                owner={result.detail.owner}
                repo={result.detail.repo}
                number={result.detail.number}
                files={result.detail.files.map((file) => file.path)}
                live={result.result === "ready"}
                self={
                  result.detail.author.toLowerCase() ===
                  result.detail.viewerLogin.toLowerCase()
                }
              />
              <ResolvePanel />
              {tracked ? (
                <DoneProvider
                  nodeId={result.detail.nodeId}
                  initial={Object.keys(result.marks.done)}
                >
                  {frame}
                </DoneProvider>
              ) : (
                frame
              )}
            </ResolveProvider>
          </DraftProvider>
        </>
      );
    }
    case "not_tracked":
      return (
        <PrState
          kind="not_tracked"
          url={result.url}
          back={back}
          level={level}
        />
      );
    case "error":
      return (
        <PrState
          kind="error"
          code={result.code}
          retryAt={result.retryAt}
          retryInMs={retryInMs(result.retryAt, clockNow())}
          back={back}
          level={level}
        />
      );
    case "invalid_address":
      return <PrState kind="invalid_address" back={back} level={level} />;
  }
}
