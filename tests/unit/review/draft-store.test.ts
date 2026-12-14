import { expect, it, vi } from "vitest";
import {
  DraftStore,
  commentsAt,
} from "@/components/sections/review/DraftProvider";
import type { DraftCommentView, DraftView } from "@/lib/review/schema";

const comment = (id: number, path: string, line = 1): DraftCommentView => ({
  id,
  source: "ai",
  path,
  side: "RIGHT",
  line,
  startLine: null,
  severity: null,
  rule: null,
  explanation: "",
  body: `body ${id}`,
  suggestion: null,
  edited: false,
  state: "active",
  deleteReason: null,
  stale: false,
  notAnchored: false,
  githubFlag: null,
  similarThreadId: null,
  version: 1,
});

const draft = (comments: DraftCommentView[]): DraftView => ({
  nodeId: "N",
  mode: "review",
  state: "open",
  verdict: null,
  summary: "",
  submitState: "idle",
  submittedUrl: null,
  comments,
  version: 1,
});

it("wakes only the file whose comments changed", () => {
  const store = new DraftStore(draft([comment(1, "a.ts"), comment(2, "b.ts")]));
  const a = vi.fn();
  const b = vi.fn();
  const all = vi.fn();
  store.subscribeFile("a.ts", a);
  store.subscribeFile("b.ts", b);
  store.subscribe(all);

  store.upsertComment({ ...comment(1, "a.ts"), body: "changed", version: 2 });
  expect(a).toHaveBeenCalledTimes(1);
  expect(b).not.toHaveBeenCalled();
  expect(all).toHaveBeenCalledTimes(1);
});

it("keeps the same array for an untouched file, and adds and removes comments", () => {
  const store = new DraftStore(draft([comment(1, "a.ts"), comment(2, "b.ts")]));
  const before = store.getFile("b.ts");
  store.upsertComment(comment(3, "a.ts", 9));
  expect(store.getFile("b.ts")).toBe(before);
  expect(store.getFile("a.ts").map((c) => c.id)).toEqual([1, 3]);
  store.removeComment(1);
  expect(store.getFile("a.ts").map((c) => c.id)).toEqual([3]);
  store.patchDraft({ summary: "s" });
  expect(store.getDraft()?.summary).toBe("s");
});

it("is empty and harmless when there is no draft", () => {
  const store = new DraftStore(null);
  store.upsertComment(comment(1, "a.ts"));
  expect(store.getFile("a.ts")).toEqual([]);
  expect(store.getDraft()).toBeNull();
});

it("finds the active comments that end on a line and side, in order", () => {
  const list = [
    comment(1, "a.ts", 4),
    { ...comment(2, "a.ts", 4), state: "deleted" as const },
    { ...comment(3, "a.ts", 4), side: "LEFT" as const },
    comment(4, "a.ts", 4),
  ];
  expect(commentsAt(list, "RIGHT", 4).map((c) => c.id)).toEqual([1, 4]);
});
