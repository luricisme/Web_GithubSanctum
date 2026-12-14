import { describe, expect, it } from "vitest";
import {
  GithubError,
  fetchReviewTarget,
  fetchReviewThreads,
} from "@/server/github";
import { isReadOnlyGraphql } from "../../support/fixtures";
import { useFixtures } from "../../support/msw-server";
import {
  answer,
  graphqlRequest,
  recordingClient,
} from "../../support/github-test-client";

// fetchReviewTarget and fetchReviewThreads (specs/007-ai-review-line-comments/contracts/
// github-review-operations.md): hand-written answers with invented names, no real data.

const REF = { owner: "acme-co", repo: "shop", number: 7 };
const HEAD = "a".repeat(40);
const BASE = "b".repeat(40);

const target = (over: Record<string, unknown> = {}) => ({
  repository: {
    pullRequest: {
      id: "PR_shop_7",
      state: "OPEN",
      isDraft: false,
      headRefName: "feat/cart",
      headRefOid: HEAD,
      baseRefName: "main",
      baseRefOid: BASE,
      isCrossRepository: false,
      headRepository: { nameWithOwner: "acme-co/shop" },
      baseRepository: {
        nameWithOwner: "acme-co/shop",
        url: "https://github.com/acme-co/shop",
      },
      author: { login: "priya-nair" },
      ...over,
    },
  },
  viewer: { login: "alex-rivera" },
});

const use = (body: unknown) =>
  useFixtures([answer(graphqlRequest("ReviewTarget"), { data: body })]);

describe("fetchReviewTarget", () => {
  it("returns a valid PrTarget whose cloneUrl is the base repository", async () => {
    use(target());
    const { client } = recordingClient();
    const result = await fetchReviewTarget(client, REF);
    expect(result.kind).toBe("open");
    if (result.kind !== "open") return;
    expect(result.target).toMatchObject({
      owner: "acme-co",
      repo: "shop",
      number: 7,
      headOid: HEAD,
      baseOid: BASE,
      headRepo: "acme-co/shop",
      baseRepo: "acme-co/shop",
      cloneUrl: "https://github.com/acme-co/shop.git",
    });
    expect(result).toMatchObject({
      nodeId: "PR_shop_7",
      authorLogin: "priya-nair",
      viewerLogin: "alex-rivera",
      isDraft: false,
    });
  });

  it("keeps the fork as the head repository and the base as the clone", async () => {
    use(
      target({
        isCrossRepository: true,
        headRepository: { nameWithOwner: "someone/shop" },
      }),
    );
    const result = await fetchReviewTarget(recordingClient().client, REF);
    expect(result.kind === "open" && result.target.headRepo).toBe(
      "someone/shop",
    );
    expect(result.kind === "open" && result.target.cloneUrl).toBe(
      "https://github.com/acme-co/shop.git",
    );
  });

  it("uses the base repository when the fork was deleted", async () => {
    use(target({ headRepository: null }));
    const result = await fetchReviewTarget(recordingClient().client, REF);
    expect(result.kind === "open" && result.target.headRepo).toBe(
      "acme-co/shop",
    );
  });

  it("answers ended for a merged or closed PR", async () => {
    use(target({ state: "MERGED" }));
    expect(await fetchReviewTarget(recordingClient().client, REF)).toEqual({
      kind: "ended",
      state: "merged",
    });
    use(target({ state: "CLOSED" }));
    expect(await fetchReviewTarget(recordingClient().client, REF)).toEqual({
      kind: "ended",
      state: "closed",
    });
  });

  it("is pr_not_found for a missing PR and for an invalid address, before any request", async () => {
    use({ repository: { pullRequest: null }, viewer: { login: "x" } });
    await expect(
      fetchReviewTarget(recordingClient().client, REF),
    ).rejects.toMatchObject({ code: "pr_not_found" });
    const { client, seen } = recordingClient();
    await expect(
      fetchReviewTarget(client, { owner: "../x", repo: "y", number: 1 }),
    ).rejects.toMatchObject({ code: "pr_not_found" });
    expect(seen).toHaveLength(0);
  });

  it("refuses a head that is not a full commit id, as unknown", async () => {
    use(target({ headRefOid: "abc" }));
    await expect(
      fetchReviewTarget(recordingClient().client, REF),
    ).rejects.toBeInstanceOf(GithubError);
  });

  it("sends only a GraphQL query", async () => {
    use(target());
    const { client, seen } = recordingClient();
    await fetchReviewTarget(client, REF);
    expect(seen).toHaveLength(1);
    expect(seen[0].method).toBe("POST");
    expect(isReadOnlyGraphql(seen[0].graphqlQuery)).toBe(true);
  });
});

const threadNode = (
  id: string,
  line: number,
  over: Record<string, unknown> = {},
) => ({
  id,
  isResolved: false,
  isOutdated: false,
  path: "src/a.ts",
  line,
  startLine: null,
  originalLine: line,
  diffSide: "RIGHT",
  startDiffSide: null,
  resolvedBy: null,
  comments: {
    totalCount: 1,
    nodes: [
      {
        id: `${id}_c1`,
        body: "Please check this.",
        createdAt: "2026-12-01T10:00:00Z",
        url: "https://github.com/acme-co/shop/pull/7#discussion_r1",
        diffHunk: "@@ -1 +1 @@\n+x",
        author: { login: "dev-two" },
      },
    ],
  },
  ...over,
});

describe("fetchReviewThreads", () => {
  const page = (
    nodes: unknown[],
    hasNextPage = false,
    endCursor: string | null = null,
  ) => ({
    repository: {
      pullRequest: {
        reviewThreads: { pageInfo: { hasNextPage, endCursor }, nodes },
      },
    },
  });

  it("returns the threads, one page or several, and sends only queries", async () => {
    useFixtures([
      answer(
        graphqlRequest("ReviewThreads", {
          after: null,
          name: "shop",
          number: 7,
          owner: "acme-co",
        }),
        {
          data: page([threadNode("T1", 3)], true, "CUR1"),
        },
      ),
      answer(
        graphqlRequest("ReviewThreads", {
          after: "CUR1",
          name: "shop",
          number: 7,
          owner: "acme-co",
        }),
        {
          data: page([threadNode("T2", 9, { isResolved: true })]),
        },
      ),
    ]);
    const { client, seen } = recordingClient();
    const threads = await fetchReviewThreads(client, REF);
    expect(threads.map((t) => [t.id, t.line, t.isResolved])).toEqual([
      ["T1", 3, false],
      ["T2", 9, true],
    ]);
    expect(seen).toHaveLength(2);
    for (const request of seen)
      expect(isReadOnlyGraphql(request.graphqlQuery)).toBe(true);
  });

  it("skips a thread it cannot read and is pr_not_found for a missing PR", async () => {
    useFixtures([
      answer(graphqlRequest("ReviewThreads"), {
        data: page([{ nonsense: true }, threadNode("T1", 3)]),
      }),
    ]);
    const threads = await fetchReviewThreads(recordingClient().client, REF);
    expect(threads.map((t) => t.id)).toEqual(["T1"]);
    useFixtures([
      answer(graphqlRequest("ReviewThreads"), {
        data: { repository: { pullRequest: null } },
      }),
    ]);
    await expect(
      fetchReviewThreads(recordingClient().client, REF),
    ).rejects.toMatchObject({ code: "pr_not_found" });
  });
});
