import { describe, expect, it } from "vitest";
import { prDetailSchema } from "@/lib/pr/schema";
import { sampleDetail } from "../support/pr-detail-sample";
import {
  countNew,
  describeNew,
  hasNew,
  isNewItem,
  newItemIds,
  nextOpenState,
  NEW_CAP,
  type Activity,
} from "@/lib/pr/new-items";

const at = (minutes: number) =>
  new Date(Date.UTC(2026, 11, 10, 8, 0) + minutes * 60_000);
const iso = (minutes: number) => at(minutes).toISOString();

describe("countNew", () => {
  const activity: Activity = {
    comments: [iso(-10), iso(5), iso(6)],
    reviews: [iso(10)],
    commits: [iso(-1), iso(0), iso(1)],
  };

  it("counts the times later than the baseline, per kind", () => {
    expect(countNew(activity, at(0))).toEqual({
      comments: 2,
      reviews: 1,
      // The item at exactly the baseline was already seen.
      commits: 1,
    });
  });

  it("returns zeros with no baseline (never opened)", () => {
    expect(countNew(activity, null)).toEqual({
      comments: 0,
      reviews: 0,
      commits: 0,
    });
    expect(countNew(activity, undefined).comments).toBe(0);
  });

  it("accepts an ISO string and ignores one that is not a time", () => {
    expect(countNew(activity, iso(0)).comments).toBe(2);
    expect(countNew(activity, "not a time").comments).toBe(0);
  });

  it("caps each kind at 100", () => {
    const many: Activity = {
      comments: Array.from({ length: 150 }, (_, index) => iso(index + 1)),
      reviews: [],
      commits: [],
    };
    expect(countNew(many, at(0)).comments).toBe(NEW_CAP);
  });
});

describe("isNewItem", () => {
  const item = { author: "priya-nair", at: iso(10) };

  it("is new when it is later than marksSince and by somebody else", () => {
    expect(isNewItem(item, at(0), "alex-rivera")).toBe(true);
  });

  it("is not new at or before marksSince", () => {
    expect(isNewItem({ ...item, at: iso(0) }, at(0), "alex-rivera")).toBe(
      false,
    );
    expect(isNewItem({ ...item, at: iso(-5) }, at(0), "alex-rivera")).toBe(
      false,
    );
  });

  it("is never new when it is mine, whatever the letter case", () => {
    expect(
      isNewItem({ ...item, author: "Alex-Rivera" }, at(0), "alex-rivera"),
    ).toBe(false);
  });

  it("counts a ghost (no author) as somebody else", () => {
    expect(isNewItem({ ...item, author: null }, at(0), "alex-rivera")).toBe(
      true,
    );
    expect(isNewItem({ ...item, author: "ghost" }, at(0), "alex-rivera")).toBe(
      true,
    );
  });

  it("is false with no marksSince (the first visit marks nothing)", () => {
    expect(isNewItem(item, null, "alex-rivera")).toBe(false);
    expect(isNewItem(item, undefined, "alex-rivera")).toBe(false);
  });

  it("is false for a time that cannot be read", () => {
    expect(isNewItem({ ...item, at: "later" }, at(0), "alex-rivera")).toBe(
      false,
    );
  });
});

describe("nextOpenState", () => {
  it("the first opening sets the baseline and marks nothing", () => {
    expect(nextOpenState(null, at(0))).toEqual({
      openedAt: at(0),
      marksSince: null,
    });
  });

  it("an opening within 30 minutes is the same visit: marksSince stays", () => {
    const previous = { openedAt: at(0), marksSince: at(-600) };
    expect(nextOpenState(previous, at(30))).toEqual({
      openedAt: at(30),
      marksSince: at(-600),
    });
    expect(nextOpenState({ openedAt: at(0), marksSince: null }, at(5))).toEqual(
      {
        openedAt: at(5),
        marksSince: null,
      },
    );
  });

  it("an opening after more than 30 minutes is a new visit: the old baseline becomes marksSince", () => {
    const previous = { openedAt: at(0), marksSince: at(-600) };
    expect(nextOpenState(previous, at(31))).toEqual({
      openedAt: at(31),
      marksSince: at(0),
    });
  });

  it("a loadedAt earlier than the stored baseline never moves it back", () => {
    const previous = { openedAt: at(60), marksSince: at(0) };
    expect(nextOpenState(previous, at(10))).toBe(previous);
  });
});

describe("describeNew", () => {
  it("lists the kinds that have a count, in words", () => {
    expect(describeNew({ comments: 2, reviews: 0, commits: 1 })).toBe(
      "2 comments, 1 commit",
    );
    expect(describeNew({ comments: 1, reviews: 1, commits: 1 })).toBe(
      "1 comment, 1 review, 1 commit",
    );
  });

  it("shows the cap as 100+", () => {
    expect(describeNew({ comments: 100, reviews: 0, commits: 0 })).toBe(
      "100+ comments",
    );
  });

  it("is empty, and hasNew is false, when nothing is new", () => {
    const none = { comments: 0, reviews: 0, commits: 0 };
    expect(describeNew(none)).toBe("");
    expect(hasNew(none)).toBe(false);
    expect(hasNew({ ...none, reviews: 1 })).toBe(true);
  });
});

describe("newItemIds", () => {
  const detail = prDetailSchema.parse({
    ...sampleDetail({
      viewerLogin: "alex-rivera",
      timeline: [
        {
          kind: "comment",
          id: "IC_old",
          author: "priya-nair",
          createdAt: iso(-30),
          body: "old",
          bodyTruncated: false,
          url: null,
        },
        {
          kind: "comment",
          id: "IC_new",
          author: "priya-nair",
          createdAt: iso(10),
          body: "new",
          bodyTruncated: false,
          url: null,
        },
        {
          kind: "comment",
          id: "IC_mine",
          author: "alex-rivera",
          createdAt: iso(11),
          body: "mine",
          bodyTruncated: false,
          url: null,
        },
        {
          kind: "review",
          id: "PRR_new",
          author: "tomas-berg",
          submittedAt: iso(12),
          verdict: "commented",
          body: "",
          bodyTruncated: false,
          lineComments: 0,
          url: null,
        },
        {
          kind: "commit",
          id: "PRC_new",
          oid: "abcdef0123456789",
          headline: "A commit",
          author: "priya-nair",
          authoredAt: iso(13),
          url: null,
        },
      ],
    }),
    loadedAt: iso(20),
  });

  it("marks timeline entries and thread comments by others after marksSince", () => {
    const withThread = {
      ...detail,
      threads: [
        {
          ...detail.threads[0],
          comments: [
            {
              ...detail.threads[0].comments[0],
              id: "TC_old",
              createdAt: iso(-60),
            },
            {
              ...detail.threads[0].comments[0],
              id: "TC_new",
              createdAt: iso(14),
            },
          ],
        },
      ],
    };
    expect([...newItemIds(withThread, at(0))].sort()).toEqual([
      "IC_new",
      "PRC_new",
      "PRR_new",
      "TC_new",
    ]);
  });

  it("marks nothing without marksSince", () => {
    expect(newItemIds(detail, null).size).toBe(0);
  });
});
