import { describe, expect, it } from "vitest";
import {
  GithubError,
  createGithubClient,
  createReview,
  deletePendingReview,
  findSubmittedReview,
  type CreateReviewInput,
} from "@/server/github";
import { anchorsFromFiles } from "@/lib/ai/anchor";
import { useFixtures } from "../../support/msw-server";
import { TEST_TOKEN, answer } from "../../support/github-test-client";

// The two writes of feature 007 (specs/007-ai-review-line-comments/contracts/github-review-operations.md):
// exactly one POST for a review, exactly one DELETE for my pending review, and nothing else.

const REF = { owner: "acme-co", repo: "shop", number: 7 };
const HEAD = "a".repeat(40);
const REVIEWS = "/repos/acme-co/shop/pulls/7/reviews";

type Sent = { method: string; path: string; body: unknown };
function spyClient() {
  const sent: Sent[] = [];
  const spy: typeof fetch = async (input, init) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    sent.push({
      method: init?.method ?? "GET",
      path: url.pathname,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
    return fetch(input, init);
  };
  return {
    sent,
    client: createGithubClient({ token: TEST_TOKEN, fetch: spy }),
  };
}

const input = (over: Partial<CreateReviewInput> = {}): CreateReviewInput => ({
  commitId: HEAD,
  event: "REQUEST_CHANGES",
  body: "Two things to fix.",
  comments: [
    { path: "src/a.ts", body: "Use a type.", line: 4, side: "RIGHT" },
    {
      path: "src/a.ts",
      body: "Group these.\n\n```suggestion\nx\n```",
      line: 9,
      startLine: 7,
      side: "RIGHT",
    },
  ],
  ...over,
});

const created = answer(
  { method: "POST", path: REVIEWS },
  {
    id: 991,
    html_url: "https://github.com/acme-co/shop/pull/7#pullrequestreview-991",
  },
);

describe("createReview", () => {
  it("sends exactly one POST with the commit, the event, the summary and every comment", async () => {
    useFixtures([created]);
    const { client, sent } = spyClient();
    const result = await createReview(client, REF, input());
    expect(result).toEqual({
      id: 991,
      url: "https://github.com/acme-co/shop/pull/7#pullrequestreview-991",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: "POST", path: REVIEWS });
    expect(sent[0].body).toEqual({
      commit_id: HEAD,
      event: "REQUEST_CHANGES",
      body: "Two things to fix.",
      comments: [
        { path: "src/a.ts", body: "Use a type.", line: 4, side: "RIGHT" },
        {
          path: "src/a.ts",
          body: "Group these.\n\n```suggestion\nx\n```",
          line: 9,
          side: "RIGHT",
          start_line: 7,
          start_side: "RIGHT",
        },
      ],
    });
  });

  it("sends the text exactly as given: no footer, no label, the suggestion block inside the body", async () => {
    useFixtures([created]);
    const { client, sent } = spyClient();
    await createReview(
      client,
      REF,
      input({ body: "", event: "APPROVE", comments: [] }),
    );
    const body = sent[0].body as { body: string; comments: unknown[] };
    expect(body.body).toBe("");
    expect(body.comments).toEqual([]);
  });

  it.each([
    ["a commit that is not a full id", { commitId: "abc" }],
    [
      "a comment with no text",
      {
        comments: [{ path: "a.ts", body: "", line: 1, side: "RIGHT" as const }],
      },
    ],
    [
      "a comment over the limit",
      {
        comments: [
          {
            path: "a.ts",
            body: "x".repeat(60_001),
            line: 1,
            side: "RIGHT" as const,
          },
        ],
      },
    ],
    [
      "an unsafe path",
      {
        comments: [
          { path: "../x", body: "t", line: 1, side: "RIGHT" as const },
        ],
      },
    ],
    [
      "a reversed range",
      {
        comments: [
          {
            path: "a.ts",
            body: "t",
            line: 1,
            startLine: 5,
            side: "RIGHT" as const,
          },
        ],
      },
    ],
    [
      "Request changes with nothing to say",
      { event: "REQUEST_CHANGES" as const, body: " ", comments: [] },
    ],
    [
      "Comment with nothing to say",
      { event: "COMMENT" as const, body: "", comments: [] },
    ],
  ])("refuses %s before any request leaves", async (_name, over) => {
    useFixtures([created]);
    const { client, sent } = spyClient();
    await expect(createReview(client, REF, input(over))).rejects.toMatchObject({
      code: "review_rejected",
    });
    expect(sent).toHaveLength(0);
  });

  it("refuses a comment whose position is not in the diff it was given", async () => {
    useFixtures([created]);
    const { client, sent } = spyClient();
    const anchors = anchorsFromFiles([
      {
        path: "src/a.ts",
        previousPath: null,
        changeType: "modified",
        patch: "@@ -1,3 +1,3 @@\n a\n-b\n+B\n c",
      },
    ]);
    await expect(
      createReview(
        client,
        REF,
        input({
          comments: [{ path: "src/a.ts", body: "t", line: 50, side: "RIGHT" }],
        }),
        { anchors },
      ),
    ).rejects.toMatchObject({ code: "review_rejected" });
    expect(sent).toHaveLength(0);
    await createReview(
      client,
      REF,
      input({
        comments: [{ path: "src/a.ts", body: "t", line: 2, side: "RIGHT" }],
      }),
      { anchors },
    );
    expect(sent).toHaveLength(1);
  });

  it.each([
    [422, {}, "review_rejected"],
    [401, {}, "token_rejected"],
    [
      403,
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "9999999999" },
      "rate_limited",
    ],
    [403, {}, "access_denied"],
    [404, {}, "pr_not_found"],
    [502, {}, "github_unavailable"],
  ])(
    "maps a %s answer to %s and keeps nothing GitHub said",
    async (status, headers, code) => {
      useFixtures([
        answer(
          { method: "POST", path: REVIEWS },
          { message: "GitHub's own text with ghp_" + "z".repeat(30) },
          { status, headers },
        ),
      ]);
      const { client } = spyClient();
      const error = await createReview(client, REF, input()).catch(
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(GithubError);
      expect((error as GithubError).code).toBe(code);
      expect((error as GithubError).message).toBe(
        `GitHub request failed: ${code}`,
      );
    },
  );

  it("is outcome_unknown when the request never got an answer, and when the answer cannot be read", async () => {
    const dropped: typeof fetch = async () => {
      throw new TypeError("socket hang up");
    };
    const client = createGithubClient({ token: TEST_TOKEN, fetch: dropped });
    await expect(createReview(client, REF, input())).rejects.toMatchObject({
      code: "outcome_unknown",
    });

    useFixtures([
      answer({ method: "POST", path: REVIEWS }, { unexpected: true }),
    ]);
    await expect(
      createReview(spyClient().client, REF, input()),
    ).rejects.toMatchObject({ code: "outcome_unknown" });
    useFixtures([
      answer(
        { method: "POST", path: REVIEWS },
        { id: 1, html_url: "https://evil.test/x" },
      ),
    ]);
    await expect(
      createReview(spyClient().client, REF, input()),
    ).rejects.toMatchObject({ code: "outcome_unknown" });
  });
});

describe("deletePendingReview", () => {
  it("sends one DELETE to the review's own path and nothing else", async () => {
    useFixtures([
      answer({ method: "DELETE", path: `${REVIEWS}/55` }, {}, { status: 200 }),
    ]);
    const { client, sent } = spyClient();
    await deletePendingReview(client, REF, 55);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: "DELETE", path: `${REVIEWS}/55` });
  });

  it("treats a 404 as success and refuses a bad id before any request", async () => {
    useFixtures([
      answer(
        { method: "DELETE", path: `${REVIEWS}/56` },
        { message: "Not Found" },
        { status: 404 },
      ),
    ]);
    const { client, sent } = spyClient();
    await expect(deletePendingReview(client, REF, 56)).resolves.toBeUndefined();
    await expect(deletePendingReview(client, REF, 0)).rejects.toMatchObject({
      code: "review_rejected",
    });
    await expect(
      deletePendingReview(client, { ...REF, owner: "../x" }, 5),
    ).rejects.toMatchObject({ code: "pr_not_found" });
    expect(sent).toHaveLength(1);
  });

  it("maps a refusal to a code", async () => {
    useFixtures([
      answer(
        { method: "DELETE", path: `${REVIEWS}/57` },
        { message: "no" },
        { status: 403 },
      ),
    ]);
    await expect(
      deletePendingReview(spyClient().client, REF, 57),
    ).rejects.toMatchObject({ code: "access_denied" });
  });
});

describe("findSubmittedReview", () => {
  const review = (id: number, over: Record<string, unknown> = {}) => ({
    id,
    user: { login: "alex-rivera" },
    state: "COMMENTED",
    submitted_at: "2026-12-14T10:00:30Z",
    commit_id: HEAD,
    html_url: `https://github.com/acme-co/shop/pull/7#pullrequestreview-${id}`,
    ...over,
  });
  const commentsOf = (id: number, n: number) =>
    answer(
      { method: "GET", path: `${REVIEWS}/${id}/comments` },
      Array.from({ length: n }, (_, i) => ({ id: i + 1 })),
    );
  const match = {
    since: new Date("2026-12-14T10:00:00Z"),
    commitId: HEAD,
    commentCount: 2,
  };

  it("finds my review by time window, commit and comment count, and only GETs", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [
        review(1, { submitted_at: "2026-12-13T09:00:00Z" }), // too old
        review(2, { user: { login: "someone-else" } }), // not mine
        review(3, { state: "PENDING" }), // pending
        review(4, { commit_id: "b".repeat(40) }), // other commit
        review(5), // wrong count
        review(6), // the one
      ]),
      commentsOf(5, 3),
      commentsOf(6, 2),
    ]);
    const { client, sent } = spyClient();
    const found = await findSubmittedReview(client, REF, "Alex-Rivera", match);
    expect(found).toEqual({
      id: 6,
      url: "https://github.com/acme-co/shop/pull/7#pullrequestreview-6",
    });
    expect(sent.every((s) => s.method === "GET")).toBe(true);
  });

  it("returns null when GitHub shows no matching review", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [
        review(1, { submitted_at: "2026-12-01T00:00:00Z" }),
      ]),
    ]);
    expect(
      await findSubmittedReview(spyClient().client, REF, "alex-rivera", match),
    ).toBeNull();
  });
});
