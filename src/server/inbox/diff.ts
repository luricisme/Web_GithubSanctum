// What is new since the previous fetch (data-model.md "New items for the notification"). Pure: the
// caller decides whether a baseline exists and which repositories are in scope.

export type PrSnapshot = {
  list: "mine" | "review";
  nodeId: string;
  owner: string;
  repo: string;
  reviewReason: "requested" | "reviewed_changed" | null;
  commentsCount: number;
  reviewsCount: number;
};

export type NewItem = {
  owner: string;
  repo: string;
  reviewRequests: number;
  newComments: number;
  newReviews: number;
};

export type NewCounts = {
  reviewRequests: number;
  newComments: number;
  newReviews: number;
};

/**
 * Per-PR changes between two fetches. A review request is a `requested` row that was not a
 * `requested` row before; new comments and reviews are growth in the counts of my own PRs that
 * already existed. A PR that did not exist before contributes only a review request.
 */
export function computeNewItems(
  previous: PrSnapshot[],
  next: PrSnapshot[],
): NewItem[] {
  const before = new Map(previous.map((pr) => [`${pr.list}:${pr.nodeId}`, pr]));
  const items: NewItem[] = [];
  for (const pr of next) {
    const earlier = before.get(`${pr.list}:${pr.nodeId}`);
    const item: NewItem = {
      owner: pr.owner,
      repo: pr.repo,
      reviewRequests: 0,
      newComments: 0,
      newReviews: 0,
    };
    if (pr.list === "review" && pr.reviewReason === "requested") {
      if (!earlier || earlier.reviewReason !== "requested") {
        item.reviewRequests = 1;
      }
    }
    if (pr.list === "mine" && earlier) {
      item.newComments = Math.max(0, pr.commentsCount - earlier.commentsCount);
      item.newReviews = Math.max(0, pr.reviewsCount - earlier.reviewsCount);
    }
    if (item.reviewRequests + item.newComments + item.newReviews > 0) {
      items.push(item);
    }
  }
  return items;
}

/** Totals over the items whose repository is visible under the scope settings. */
export function sumNewItems(
  items: NewItem[],
  isVisible: (owner: string, repo: string) => boolean,
): NewCounts {
  const counts: NewCounts = {
    reviewRequests: 0,
    newComments: 0,
    newReviews: 0,
  };
  for (const item of items) {
    if (!isVisible(item.owner, item.repo)) continue;
    counts.reviewRequests += item.reviewRequests;
    counts.newComments += item.newComments;
    counts.newReviews += item.newReviews;
  }
  return counts;
}
