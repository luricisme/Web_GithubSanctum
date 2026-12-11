import type { PrDetail, ReviewThread } from "@/lib/pr/schema";
import { threadDomId, timelineDomId } from "@/lib/pr/dom";
import { excerpt, visibleEscapes } from "@/lib/pr/text";

// The entries of the thread panel (data-model.md, "Panel entries"): every review thread and every
// general comment or review summary, ready to list, filter and jump to. Pure: the server builds
// them, and the client filters them again when a Done mark changes.

export type PanelState = "unresolved" | "resolved" | "outdated" | "done";

export type PanelEntry = {
  id: string;
  kind: "thread" | "general";
  // `path:line` for a thread, "General" for a comment or review summary.
  where: string;
  author: string;
  excerpt: string;
  replies: number;
  // A general item that is not marked done has no state word.
  state: PanelState | null;
  isNew: boolean;
  // The id of the element to jump to, and the view that holds it.
  target: string;
  tab: "files" | "conversation";
};

export type PanelFilter = "unresolved" | "all";

/** A resolved thread is resolved even if it is outdated; an outdated one nobody resolved is still open. */
export function panelThreadState(
  thread: Pick<ReviewThread, "isResolved" | "isOutdated">,
): "unresolved" | "resolved" | "outdated" {
  if (thread.isResolved) return "resolved";
  return thread.isOutdated ? "outdated" : "unresolved";
}

const lineOf = (thread: ReviewThread) => thread.line ?? thread.originalLine;

const timeOf = (entry: PrDetail["timeline"][number]) =>
  Date.parse(
    entry.kind === "comment"
      ? entry.createdAt
      : entry.kind === "review"
        ? entry.submittedAt
        : entry.authoredAt,
  );

/**
 * Threads first, in file order and then line order, then general comments in time order. A thread
 * on a path that is not among the files goes after the others, in the order GitHub gave them.
 */
export function buildPanelEntries(
  detail: Pick<PrDetail, "files" | "threads" | "timeline">,
  done: Readonly<Record<string, true>> = {},
  newIds: ReadonlySet<string> = new Set(),
): PanelEntry[] {
  const fileOrder = new Map(
    detail.files.map((file, index) => [file.path, index]),
  );
  const threads = detail.threads
    .map((thread, index) => ({ thread, index }))
    .sort((a, b) => {
      const fileA = fileOrder.get(a.thread.path) ?? Number.MAX_SAFE_INTEGER;
      const fileB = fileOrder.get(b.thread.path) ?? Number.MAX_SAFE_INTEGER;
      return (
        fileA - fileB ||
        (lineOf(a.thread) ?? 0) - (lineOf(b.thread) ?? 0) ||
        a.index - b.index
      );
    })
    .map(({ thread }): PanelEntry => {
      const first = thread.comments[0];
      const line = lineOf(thread);
      const path = visibleEscapes(thread.path);
      return {
        id: thread.id,
        kind: "thread",
        where: line === null ? path : `${path}:${line}`,
        author: first ? visibleEscapes(first.author) : "ghost",
        excerpt: excerpt(first?.body ?? "", 120),
        replies: Math.max(0, thread.commentsTotal - 1),
        state: panelThreadState(thread),
        isNew: thread.comments.some((comment) => newIds.has(comment.id)),
        target: threadDomId(thread.id),
        tab: "files",
      };
    });

  const general = detail.timeline
    .filter(
      (entry) =>
        (entry.kind === "comment" || entry.kind === "review") &&
        entry.body.trim() !== "",
    )
    .sort((a, b) => timeOf(a) - timeOf(b))
    .map((entry): PanelEntry => {
      if (entry.kind === "commit") throw new Error("unreachable");
      return {
        id: entry.id,
        kind: "general",
        where: "General",
        author: visibleEscapes(entry.author),
        excerpt: excerpt(entry.body, 120),
        replies: 0,
        state: done[entry.id] ? "done" : null,
        isNew: newIds.has(entry.id),
        target: timelineDomId(entry.id),
        tab: "conversation",
      };
    });

  return [...threads, ...general];
}

/** `unresolved` keeps open threads and general items not marked done; `all` keeps everything. */
export function filterEntries(
  entries: readonly PanelEntry[],
  filter: PanelFilter,
): PanelEntry[] {
  if (filter === "all") return [...entries];
  return entries.filter((entry) =>
    entry.kind === "thread"
      ? entry.state !== "resolved"
      : entry.state !== "done",
  );
}

/** Unresolved on a PR I wrote; All on one awaiting my review and on one that is not in my lists. */
export function defaultFilter(list: "mine" | "review" | null): PanelFilter {
  return list === "mine" ? "unresolved" : "all";
}

/** The number the inbox row shows: threads nobody resolved. */
export const unresolvedThreadCount = (
  threads: readonly Pick<ReviewThread, "isResolved">[],
) => threads.filter((thread) => !thread.isResolved).length;
