import { describe, expect, it } from "vitest";
import {
  buildPanelEntries,
  defaultFilter,
  filterEntries,
  panelThreadState,
  unresolvedThreadCount,
} from "@/lib/pr/panel";
import { prDetailSchema, type PrDetail } from "@/lib/pr/schema";
import { sampleDetail } from "../support/pr-detail-sample";

const detail = (over: Parameters<typeof sampleDetail>[0] = {}): PrDetail =>
  prDetailSchema.parse({
    ...sampleDetail(over),
    loadedAt: "2026-12-11T08:00:00.000Z",
  });

const comment = (id: string, createdAt: string, body = "A comment") => ({
  kind: "comment" as const,
  id,
  author: "priya-nair",
  createdAt,
  body,
  bodyTruncated: false,
  url: null,
});

const review = (id: string, submittedAt: string, body: string) => ({
  kind: "review" as const,
  id,
  author: "tomas-berg",
  submittedAt,
  verdict: "commented" as const,
  body,
  bodyTruncated: false,
  lineComments: 0,
  url: null,
});

const thread = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  path: "src/a.ts",
  side: "right" as const,
  line: 2,
  startLine: null,
  originalLine: 2,
  isResolved: false,
  isOutdated: false,
  resolvedBy: null,
  diffHunk: "@@ -1 +1 @@",
  comments: [
    {
      id: `${id}-c1`,
      author: "priya-nair",
      createdAt: "2026-12-09T08:00:00.000Z",
      body: "Why?",
      url: null,
    },
  ],
  commentsTotal: 1,
  ...over,
});

describe("buildPanelEntries", () => {
  it("lists threads with where, author, excerpt, replies and state", () => {
    const entries = buildPanelEntries(
      detail({
        timeline: [],
        threads: [
          thread("T1", {
            comments: [
              {
                id: "c1",
                author: "priya-nair",
                createdAt: "2026-12-09T08:00:00.000Z",
                body: "**Why** a fixed cycle?\nSecond line",
                url: null,
              },
            ],
            commentsTotal: 3,
          }),
        ],
      }),
    );
    expect(entries).toEqual([
      {
        id: "T1",
        kind: "thread",
        where: "src/a.ts:2",
        author: "priya-nair",
        excerpt: "Why a fixed cycle?",
        replies: 2,
        state: "unresolved",
        isNew: false,
        target: "thread-T1",
        tab: "files",
      },
    ]);
  });

  it("lists comments and review summaries as General, and skips a review with no text and commits", () => {
    const entries = buildPanelEntries(
      detail({
        threads: [],
        timeline: [
          comment("IC_1", "2026-12-09T09:00:00.000Z", "Looks good"),
          review("PRR_1", "2026-12-09T10:00:00.000Z", "Two nits"),
          review("PRR_2", "2026-12-09T11:00:00.000Z", "  "),
          {
            kind: "commit",
            id: "PRC_1",
            oid: "abcdef0123456789",
            headline: "A commit",
            author: "alex-rivera",
            authoredAt: "2026-12-09T12:00:00.000Z",
            url: null,
          },
        ],
      }),
    );
    expect(entries.map((entry) => [entry.id, entry.where, entry.tab])).toEqual([
      ["IC_1", "General", "conversation"],
      ["PRR_1", "General", "conversation"],
    ]);
    expect(entries[0].target).toBe("timeline-IC_1");
  });

  it("puts threads first in file and line order, then general comments in time order", () => {
    const entries = buildPanelEntries(
      detail({
        timeline: [
          comment("late", "2026-12-10T09:00:00.000Z"),
          comment("early", "2026-12-08T09:00:00.000Z"),
        ],
        threads: [
          thread("b-5", { path: "src/b.ts", line: 5 }),
          thread("a-9", { path: "src/a.ts", line: 9 }),
          thread("a-2", { path: "src/a.ts", line: 2 }),
          thread("gone", { path: "removed.ts", line: 1 }),
          thread("a-old", {
            path: "src/a.ts",
            line: null,
            originalLine: 4,
            isOutdated: true,
          }),
        ],
        files: [
          { ...sampleDetail().files[0], path: "src/a.ts" },
          { ...sampleDetail().files[1], path: "src/b.ts" },
        ],
      }),
    );
    expect(entries.map((entry) => entry.id)).toEqual([
      "a-2",
      "a-old",
      "a-9",
      "b-5",
      "gone",
      "early",
      "late",
    ]);
  });

  it("shows an outdated thread's original line, and only the path when there is none", () => {
    const entries = buildPanelEntries(
      detail({
        timeline: [],
        threads: [
          thread("o", { line: null, originalLine: 12, isOutdated: true }),
          thread("n", { line: null, originalLine: null, isOutdated: true }),
        ],
      }),
    );
    const where = (id: string) =>
      entries.find((entry) => entry.id === id)?.where;
    expect(where("o")).toBe("src/a.ts:12");
    expect(where("n")).toBe("src/a.ts");
  });

  it("marks a general item done from the done marks, and shows invisible characters in names", () => {
    const [entry] = buildPanelEntries(
      detail({
        threads: [],
        timeline: [
          {
            ...comment("IC_1", "2026-12-09T09:00:00.000Z"),
            author: "ev\u200Bil",
          },
        ],
      }),
      { IC_1: true },
    );
    expect(entry.state).toBe("done");
    expect(entry.author).toBe("ev\\u{200B}il");
  });

  it("flags entries the caller says are new", () => {
    const [t, g] = buildPanelEntries(
      detail({
        threads: [thread("T1")],
        timeline: [comment("IC_1", "2026-12-09T09:00:00.000Z")],
      }),
      {},
      new Set(["T1-c1", "IC_1"]),
    );
    expect(t.isNew).toBe(true);
    expect(g.isNew).toBe(true);
  });
});

describe("panelThreadState", () => {
  it("counts an outdated thread that is also resolved as resolved", () => {
    expect(panelThreadState({ isResolved: true, isOutdated: true })).toBe(
      "resolved",
    );
    expect(panelThreadState({ isResolved: false, isOutdated: true })).toBe(
      "outdated",
    );
    expect(panelThreadState({ isResolved: false, isOutdated: false })).toBe(
      "unresolved",
    );
  });
});

describe("filterEntries", () => {
  const entries = buildPanelEntries(
    detail({
      timeline: [
        comment("open", "2026-12-09T09:00:00.000Z"),
        comment("finished", "2026-12-09T10:00:00.000Z"),
      ],
      threads: [
        thread("un"),
        thread("old", { isOutdated: true, line: null }),
        thread("res", { isResolved: true }),
        thread("res-old", { isResolved: true, isOutdated: true, line: null }),
      ],
    }),
    { finished: true },
  );

  it("Unresolved keeps open threads (outdated ones too) and general items not done", () => {
    expect(
      filterEntries(entries, "unresolved").map((entry) => entry.id),
    ).toEqual(["un", "old", "open"]);
  });

  it("All keeps everything", () => {
    expect(filterEntries(entries, "all")).toHaveLength(6);
  });
});

describe("defaultFilter", () => {
  it("is Unresolved on my PRs, All on PRs awaiting my review and on PRs not in my lists", () => {
    expect(defaultFilter("mine")).toBe("unresolved");
    expect(defaultFilter("review")).toBe("all");
    expect(defaultFilter(null)).toBe("all");
  });
});

describe("unresolvedThreadCount", () => {
  it("equals the number of threads with isResolved false, as the inbox row counts them", () => {
    const threads = [
      thread("1"),
      thread("2", { isOutdated: true, line: null }),
      thread("3", { isResolved: true }),
    ];
    expect(unresolvedThreadCount(threads)).toBe(2);
    expect(
      filterEntries(
        buildPanelEntries(detail({ timeline: [], threads })),
        "unresolved",
      ),
    ).toHaveLength(2);
  });
});
