import { describe, expect, it } from "vitest";
import { fetchInboxPullRequests } from "@/server/github";
import { searchNode, type ActivityInput } from "../../support/search-nodes";
import { useFixtures as serveFixtures } from "../../support/msw-server";
import {
  answer,
  graphqlRequest,
  recordingClient,
} from "../../support/github-test-client";

// Contract test 6: the activity lists the inbox badge is built from (research R1).

const ME = "octo-dev";
const search = (q: string, nodes: object[]) =>
  answer(graphqlRequest("InboxSearch", { q, after: null }), {
    data: {
      search: {
        issueCount: nodes.length,
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes,
      },
    },
  });

async function activityOf(activity: ActivityInput, author: string | null = ME) {
  serveFixtures([
    search(`is:pr is:open author:${ME}`, [
      searchNode({
        id: "PR_a",
        number: 1,
        owner: "acme",
        repo: "app",
        author,
        activity,
      }),
    ]),
    search(`is:pr is:open review-requested:${ME}`, []),
    search(`is:pr is:open assignee:${ME} -author:${ME}`, []),
    search(`is:pr is:open reviewed-by:${ME} -author:${ME}`, []),
  ]);
  const { client } = recordingClient();
  const { mine } = await fetchInboxPullRequests(client, ME);
  return mine[0].activity!;
}

const T = (minute: number) =>
  `2026-12-10T09:${String(minute).padStart(2, "0")}:00.000Z`;

describe("fetchInboxPullRequests: activity", () => {
  it("leaves out my own comments, reviews and commits, whatever the letter case", async () => {
    const activity = await activityOf({
      comments: [
        { at: T(1), by: "octo-dev" },
        { at: T(2), by: "Octo-Dev" },
        { at: T(3), by: "priya-nair" },
      ],
      reviews: [
        { at: T(4), by: "octo-dev" },
        { at: T(5), by: "tomas-berg" },
      ],
      commits: [
        // Mine as author, mine as committer, and somebody else's.
        { at: T(6), author: "octo-dev" },
        { at: T(7), author: "priya-nair", committer: "octo-dev" },
        { at: T(8), author: "priya-nair", committer: "priya-nair" },
      ],
    });
    expect(activity).toEqual({
      comments: [T(3)],
      reviews: [T(5)],
      commits: [T(8)],
    });
  });

  it("counts a null author and a commit with no linked account as somebody else's", async () => {
    const activity = await activityOf({
      comments: [{ at: T(1), by: null }],
      reviews: [{ at: T(2), by: null }],
      commits: [{ at: T(3), author: null, committer: null }],
    });
    expect(activity).toEqual({
      comments: [T(1)],
      reviews: [T(2)],
      commits: [T(3)],
    });
  });

  it("skips a pending review and a review with no submission time", async () => {
    const activity = await activityOf({
      reviews: [
        { at: T(1), by: "priya-nair", state: "PENDING" },
        { at: null, by: "priya-nair" },
        { at: T(2), by: "priya-nair", state: "APPROVED" },
      ],
    });
    expect(activity.reviews).toEqual([T(2)]);
  });

  it("sorts each list ascending and keeps the newest 100", async () => {
    const minutes = Array.from({ length: 130 }, (_, index) => index);
    const at = (minute: number) =>
      new Date(Date.UTC(2026, 11, 10, 0, 0) + minute * 60_000).toISOString();
    const activity = await activityOf({
      // Given newest first, as GitHub could return them.
      comments: [...minutes].reverse().map((minute) => ({
        at: at(minute),
        by: "priya-nair",
      })),
    });
    expect(activity.comments).toHaveLength(100);
    expect(activity.comments[0]).toBe(at(30));
    expect(activity.comments[99]).toBe(at(129));
    expect([...activity.comments].sort()).toEqual(activity.comments);
  });

  it("is empty for a PR with no activity", async () => {
    expect(await activityOf({})).toEqual({
      comments: [],
      reviews: [],
      commits: [],
    });
  });

  it("selects the newest commit as lastCommit and keeps the CI state mapping", async () => {
    serveFixtures([
      search(`is:pr is:open author:${ME}`, [
        searchNode({
          id: "PR_a",
          number: 1,
          owner: "acme",
          repo: "app",
          rollup: "FAILURE",
        }),
      ]),
      search(`is:pr is:open review-requested:${ME}`, []),
      search(`is:pr is:open assignee:${ME} -author:${ME}`, []),
      search(`is:pr is:open reviewed-by:${ME} -author:${ME}`, []),
    ]);
    const { client, seen } = recordingClient();
    const { mine } = await fetchInboxPullRequests(client, ME);
    expect(mine[0].ciState).toBe("failing");
    const query =
      seen.find((request) => request.graphqlQuery)?.graphqlQuery ?? "";
    expect(query).toMatch(/lastCommit: commits\(last: 1\)/);
    expect(query).toMatch(/commits\(last: 100\)/);
    expect(query).toMatch(/comments\(last: 100\)/);
    expect(query).toMatch(/reviews\(last: 100\)/);
    expect(query).not.toMatch(/\bmutation\b/);
  });

  it("still maps the recorded inbox answers unchanged (CI state through `commits`)", async () => {
    const { client } = recordingClient();
    const { mine } = await fetchInboxPullRequests(client, ME);
    const by = (n: number) => mine.find((pr) => pr.number === n)!;
    expect(by(101)).toMatchObject({
      ciState: "passing",
      reviewState: "approved",
    });
    expect(by(102)).toMatchObject({ ciState: "failing" });
    expect(by(103)).toMatchObject({ ciState: "pending" });
    // The recorded answers carry no activity: the lists are empty, not missing.
    expect(by(101).activity).toEqual({
      comments: [],
      reviews: [],
      commits: [],
    });
  });
});
