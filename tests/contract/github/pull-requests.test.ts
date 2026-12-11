import { describe, expect, it } from "vitest";
import { fetchInboxPullRequests } from "@/server/github";
import { useFixtures } from "../../support/msw-server";
import {
  answer,
  graphqlRequest,
  recordingClient,
} from "../../support/github-test-client";

const MINE = "is:pr is:open author:octo-dev";

describe("fetchInboxPullRequests: my PRs", () => {
  it("fetches both pages, maps every case and skips a non-PR and a hidden node", async () => {
    const { client } = recordingClient();
    const { mine, capped, partial } = await fetchInboxPullRequests(
      client,
      "octo-dev",
    );
    expect(capped).toBe(false);
    expect(partial).toEqual([]);
    expect(mine.map((pr) => pr.number)).toEqual([
      101, 102, 103, 104, 105, 106, 107,
    ]);

    const by = (n: number) => mine.find((pr) => pr.number === n)!;
    expect(by(101)).toMatchObject({
      ciState: "passing",
      reviewState: "approved",
      isDraft: false,
      unresolvedThreads: 0,
      commentsCount: 5,
      reviewsCount: 2,
      url: "https://github.com/acme-web/storefront/pull/101",
    });
    expect(by(102)).toMatchObject({
      isDraft: true,
      ciState: "failing",
      reviewState: "changes_requested",
      unresolvedThreads: 3,
    });
    expect(by(103)).toMatchObject({
      ciState: "pending",
      reviewState: "pending",
    });
    expect(by(104)).toMatchObject({ ciState: "none", reviewState: "approved" });
    expect(by(107).authorLogin).toBe("ghost");
  });

  it("adds the unresolved threads of the follow-up page for a PR with more than 100", async () => {
    const { client } = recordingClient();
    const { mine } = await fetchInboxPullRequests(client, "octo-dev");
    const big = mine.find((pr) => pr.number === 105)!;
    // 30 unresolved on the first 100, 20 more on the second page.
    expect(big.unresolvedThreads).toBe(50);
    expect(big).toMatchObject({
      changedFiles: 312,
      additions: 12345,
      deletions: 9876,
    });
  });

  it("keeps markup in a title as plain text for the UI to show", async () => {
    const { client } = recordingClient();
    const { mine } = await fetchInboxPullRequests(client, "octo-dev");
    expect(mine.find((pr) => pr.number === 106)?.title).toBe(
      '<img src=x onerror=alert(1)> & "quotes" <script>x</script>',
    );
  });

  it("stops following threads after ten pages", async () => {
    useFixtures([
      answer(graphqlRequest("PrThreads", { id: "PR_m5", after: "t1" }), {
        data: {
          node: {
            reviewThreads: {
              pageInfo: { hasNextPage: true, endCursor: "t1" },
              nodes: Array.from({ length: 20 }, () => ({ isResolved: false })),
            },
          },
        },
      }),
    ]);
    const { client, seen } = recordingClient();
    const { mine } = await fetchInboxPullRequests(client, "octo-dev");
    // 30 on the first page + 10 follow-up pages of 20.
    expect(mine.find((pr) => pr.number === 105)?.unresolvedThreads).toBe(230);
    const followUps = seen.filter((r) => r.graphqlQuery?.includes("PrThreads"));
    expect(followUps).toHaveLength(10);
  });
});

describe("fetchInboxPullRequests: review list", () => {
  it("lists requested PRs and reviewed PRs with new commits; requested wins", async () => {
    const { client } = recordingClient();
    const { review } = await fetchInboxPullRequests(client, "octo-dev");
    const reasons = Object.fromEntries(
      review.map((pr) => [pr.number, pr.reviewReason]),
    );
    expect(reasons).toEqual({
      201: "requested",
      202: "requested",
      203: "requested", // also in the reviewed search: requested wins, listed once
      301: "reviewed_changed",
    });
    expect(review).toHaveLength(4); // 302 is unchanged since my review and is dropped
    expect(review.find((pr) => pr.number === 202)?.isDraft).toBe(true);
    expect(review.find((pr) => pr.number === 201)).toMatchObject({
      authorLogin: "mia-chen",
      changedFiles: 6,
      additions: 120,
      deletions: 30,
    });
  });
});

describe("fetchInboxPullRequests: limits and partial results", () => {
  it("marks the result capped when a search reports more than 1,000 results", async () => {
    useFixtures([
      answer(graphqlRequest("InboxSearch", { q: MINE, after: null }), {
        data: {
          search: {
            issueCount: 1500,
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [],
          },
        },
      }),
    ]);
    const { client } = recordingClient();
    const result = await fetchInboxPullRequests(client, "octo-dev");
    expect(result.capped).toBe(true);
    expect(result.partial).toContain("result_cap");
  });

  it("uses the data of a partial GraphQL response and reports the organisations left out", async () => {
    useFixtures([
      answer(
        graphqlRequest("InboxSearch", { q: MINE, after: null }),
        {
          data: {
            search: {
              issueCount: 0,
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [null],
            },
          },
          errors: [
            { type: "FORBIDDEN", message: "Resource protected by SAML" },
          ],
        },
        { headers: { "x-github-sso": "partial-results; organizations=1001" } },
      ),
    ]);
    const { client } = recordingClient();
    const result = await fetchInboxPullRequests(client, "octo-dev");
    expect(result.partial).toContain("sso_required");
    expect(result.ssoOrganizations).toEqual(["1001"]);
    expect(result.mine).toEqual([]);
    expect(result.review.length).toBeGreaterThan(0);
  });

  it("raises unknown for an unexpected response and for an invalid login", async () => {
    useFixtures([
      answer(graphqlRequest("InboxSearch", { q: MINE, after: null }), {
        data: { search: "nonsense" },
      }),
    ]);
    const { client } = recordingClient();
    await expect(
      fetchInboxPullRequests(client, "octo-dev"),
    ).rejects.toMatchObject({
      code: "unknown",
    });
    await expect(
      fetchInboxPullRequests(client, "bad login; is:public"),
    ).rejects.toMatchObject({ code: "unknown" });
  });
});
