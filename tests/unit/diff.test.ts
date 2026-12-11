import { describe, expect, it } from "vitest";
import {
  computeNewItems,
  sumNewItems,
  type PrSnapshot,
} from "@/server/inbox/diff";

const snap = (over: Partial<PrSnapshot>): PrSnapshot => ({
  list: "mine",
  nodeId: "n1",
  owner: "acme",
  repo: "web",
  reviewReason: null,
  commentsCount: 0,
  reviewsCount: 0,
  ...over,
});

describe("computeNewItems (data-model.md, New items)", () => {
  it("counts a review request that was not requested before", () => {
    const next = [
      snap({ list: "review", nodeId: "r1", reviewReason: "requested" }),
      snap({ list: "review", nodeId: "r2", reviewReason: "requested" }),
      snap({ list: "review", nodeId: "r3", reviewReason: "reviewed_changed" }),
    ];
    const previous = [
      snap({ list: "review", nodeId: "r2", reviewReason: "requested" }),
    ];
    const items = computeNewItems(previous, next);
    expect(items).toEqual([
      {
        owner: "acme",
        repo: "web",
        reviewRequests: 1,
        newComments: 0,
        newReviews: 0,
      },
    ]);
  });

  it("counts a PR that moved from reviewed_changed to requested again", () => {
    const items = computeNewItems(
      [snap({ list: "review", nodeId: "r", reviewReason: "reviewed_changed" })],
      [snap({ list: "review", nodeId: "r", reviewReason: "requested" })],
    );
    expect(items.map((i) => i.reviewRequests)).toEqual([1]);
  });

  it("counts growth in comments and reviews on my PRs that existed before", () => {
    const items = computeNewItems(
      [snap({ nodeId: "a", commentsCount: 2, reviewsCount: 1 })],
      [snap({ nodeId: "a", commentsCount: 5, reviewsCount: 2 })],
    );
    expect(items).toMatchObject([{ newComments: 3, newReviews: 1 }]);
  });

  it("never counts a decrease and ignores a PR with no change", () => {
    const items = computeNewItems(
      [snap({ nodeId: "a", commentsCount: 5, reviewsCount: 3 })],
      [snap({ nodeId: "a", commentsCount: 4, reviewsCount: 3 })],
    );
    expect(items).toEqual([]);
  });

  it("gives a brand-new PR of mine no comments or reviews, only review requests count for new PRs", () => {
    const items = computeNewItems(
      [],
      [snap({ nodeId: "fresh", commentsCount: 9, reviewsCount: 4 })],
    );
    expect(items).toEqual([]);
  });

  it("does not mix lists that share a node id", () => {
    const items = computeNewItems(
      [snap({ list: "mine", nodeId: "x", commentsCount: 1 })],
      [snap({ list: "review", nodeId: "x", reviewReason: "requested" })],
    );
    expect(items).toMatchObject([{ reviewRequests: 1 }]);
  });
});

describe("sumNewItems", () => {
  const items = [
    {
      owner: "acme",
      repo: "web",
      reviewRequests: 1,
      newComments: 2,
      newReviews: 0,
    },
    {
      owner: "hidden",
      repo: "x",
      reviewRequests: 5,
      newComments: 5,
      newReviews: 5,
    },
    {
      owner: "acme",
      repo: "api",
      reviewRequests: 0,
      newComments: 1,
      newReviews: 1,
    },
  ];

  it("adds up only the visible repositories", () => {
    expect(sumNewItems(items, (owner) => owner !== "hidden")).toEqual({
      reviewRequests: 1,
      newComments: 3,
      newReviews: 1,
    });
  });

  it("is all zero when nothing is visible", () => {
    expect(sumNewItems(items, () => false)).toEqual({
      reviewRequests: 0,
      newComments: 0,
      newReviews: 0,
    });
  });
});
