"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { DraftCommentView, DraftView } from "@/lib/review/schema";

// The draft review of the PR on the page, held in the browser so that editing, deleting, restoring and
// adding a comment is instant (specs/007-ai-review-line-comments/research.md R9). The server is the
// source of truth: every action answers with the row it changed and the store takes that answer. The
// store is split by file path, so changing one comment re-renders the diff of one file, not all of them.

const NONE: readonly DraftCommentView[] = [];

export class DraftStore {
  private draft: DraftView | null;
  /** The comment I deleted last, for the restore shortcut; not part of the server's draft. */
  lastDeleted: number | null = null;
  noteDeleted(id: number | null) {
    this.lastDeleted = id;
  }
  /** The deletes the server has not answered yet, by comment: a restore waits for its own. */
  readonly deleting = new Map<number, Promise<unknown>>();
  private byPath = new Map<string, readonly DraftCommentView[]>();
  private all = new Set<() => void>();
  private files = new Map<string, Set<() => void>>();

  constructor(initial: DraftView | null) {
    this.draft = initial;
    this.byPath = group(initial);
  }

  getDraft = () => this.draft;
  getFile = (path: string) => this.byPath.get(path) ?? NONE;

  subscribe = (listener: () => void) => {
    this.all.add(listener);
    return () => this.all.delete(listener);
  };
  subscribeFile = (path: string, listener: () => void) => {
    let set = this.files.get(path);
    if (!set) this.files.set(path, (set = new Set()));
    set.add(listener);
    return () => set.delete(listener);
  };

  /** Replaces the whole draft (a reload, or a server answer that carries it all). */
  set(next: DraftView | null) {
    const before = this.byPath;
    this.draft = next;
    this.byPath = reuse(before, group(next));
    this.notify(before);
  }

  /** Puts one changed comment in place (or adds it) and bumps nothing else. */
  upsertComment(comment: DraftCommentView) {
    const draft = this.draft;
    if (!draft) return;
    const exists = draft.comments.some((c) => c.id === comment.id);
    this.set({
      ...draft,
      comments: exists
        ? draft.comments.map((c) => (c.id === comment.id ? comment : c))
        : [...draft.comments, comment],
    });
  }

  removeComment(id: number) {
    const draft = this.draft;
    if (!draft) return;
    this.set({ ...draft, comments: draft.comments.filter((c) => c.id !== id) });
  }

  /** A comment I just added. With no open draft, the server started a new one and this is all it holds. */
  addComment(comment: DraftCommentView, meta: Omit<DraftView, "comments">) {
    if (this.draft?.state === "open") this.upsertComment(comment);
    else this.set({ ...meta, comments: [comment] });
  }

  patchDraft(fields: Partial<Omit<DraftView, "comments">>) {
    const draft = this.draft;
    if (draft) this.set({ ...draft, ...fields });
  }

  private notify(before: Map<string, readonly DraftCommentView[]>) {
    const paths = new Set([...before.keys(), ...this.byPath.keys()]);
    for (const path of paths) {
      if (before.get(path) !== this.byPath.get(path))
        this.files.get(path)?.forEach((listener) => listener());
    }
    this.all.forEach((listener) => listener());
  }
}

function group(draft: DraftView | null) {
  const map = new Map<string, DraftCommentView[]>();
  for (const comment of draft?.comments ?? []) {
    const list = map.get(comment.path);
    if (list) list.push(comment);
    else map.set(comment.path, [comment]);
  }
  return map as Map<string, readonly DraftCommentView[]>;
}

// A path whose comments did not change keeps its array, so its listeners are not woken.
function reuse(
  before: Map<string, readonly DraftCommentView[]>,
  next: Map<string, readonly DraftCommentView[]>,
) {
  for (const [path, list] of next) {
    const old = before.get(path);
    if (old && old.length === list.length && old.every((c, i) => c === list[i]))
      next.set(path, old);
  }
  return next;
}

type Context = {
  store: DraftStore;
  headOid: string;
  canAdd: boolean;
  nodeId: string;
  owner: string;
  repo: string;
  number: number;
};
const DraftContext = createContext<Context | null>(null);

export function DraftProvider({
  initial,
  headOid,
  canAdd,
  pr,
  children,
}: {
  initial: DraftView | null;
  /** The head of the diff on the page: sent by the add and re-anchor actions (research R22). */
  headOid: string;
  /** I can add my own comments: a PR I did not write, and its draft is not closed with the PR. */
  canAdd: boolean;
  pr: { nodeId: string; owner: string; repo: string; number: number };
  children: ReactNode;
}) {
  const [store] = useState(() => new DraftStore(initial));
  // A new answer from the server (after router.refresh) replaces what the browser holds. The store
  // was built from the first `initial`, so setting it again to the same value is a no-op by identity.
  useEffect(() => {
    if (store.getDraft() !== initial) store.set(initial);
  }, [initial, store]);
  return (
    <DraftContext.Provider
      value={{
        store,
        headOid,
        canAdd,
        nodeId: pr.nodeId,
        owner: pr.owner,
        repo: pr.repo,
        number: pr.number,
      }}
    >
      {children}
    </DraftContext.Provider>
  );
}

const EMPTY: Context = {
  store: new DraftStore(null),
  headOid: "",
  canAdd: false,
  nodeId: "",
  owner: "",
  repo: "",
  number: 0,
};

function useCtx(): Context {
  // Outside a provider (a stored copy shown without one) there simply is no draft.
  return useContext(DraftContext) ?? EMPTY;
}

/** The whole draft; re-renders on any change. */
export function useDraft() {
  const { store, headOid, canAdd, nodeId, owner, repo, number } = useCtx();
  const draft = useSyncExternalStore(
    store.subscribe,
    store.getDraft,
    store.getDraft,
  );
  return { draft, headOid, canAdd, store, pr: { nodeId, owner, repo, number } };
}

/** Whether the line buttons that add a comment are shown (a stable boolean, no draft subscription). */
export function useCanAdd(): boolean {
  return useCtx().canAdd;
}

/** The comments of one file; re-renders only when that file's comments change. */
export function useFileComments(path: string): readonly DraftCommentView[] {
  const { store } = useCtx();
  return useSyncExternalStore(
    (listener) => store.subscribeFile(path, listener),
    () => store.getFile(path),
    () => store.getFile(path),
  );
}

/** Active comments that end on this line and side, in the order they were added. */
export function commentsAt(
  comments: readonly DraftCommentView[],
  side: "LEFT" | "RIGHT",
  line: number,
): DraftCommentView[] {
  return comments.filter(
    (c) => c.state === "active" && c.side === side && c.line === line,
  );
}
