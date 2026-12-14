import { describe, expect, it } from "vitest";
import { fetchReviewContext } from "@/server/github";
import { useFixtures } from "../../support/msw-server";
import { answer, recordingClient } from "../../support/github-test-client";

// fetchReviewContext (specs/007-ai-review-line-comments/contracts/github-review-operations.md): where my
// last review stopped, and whether "only changes since my last review" can be offered. Only GET.

const REF = { owner: "acme-co", repo: "shop", number: 7 };
const REVIEWS = "/repos/acme-co/shop/pulls/7/reviews";
const HEAD = "d".repeat(40);
const OLD = "a".repeat(40);
const OLDER = "9".repeat(40);

const review = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  user: { login: "alex-rivera" },
  state: "COMMENTED",
  submitted_at: "2026-12-10T10:00:00Z",
  commit_id: OLD,
  html_url: `https://github.com/acme-co/shop/pull/7#pullrequestreview-${id}`,
  ...over,
});
const compare = (commit: string, status: string, code = 200) =>
  answer(
    { method: "GET", path: `/repos/acme-co/shop/compare/${commit}...${HEAD}` },
    { status },
    { status: code },
  );

describe("fetchReviewContext", () => {
  it("takes my newest non-pending review, ignoring other people's and pending ones, and compares", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [
        review(1, { commit_id: OLDER, submitted_at: "2026-12-01T10:00:00Z" }),
        review(2),
        review(3, {
          user: { login: "someone-else" },
          commit_id: "f".repeat(40),
          submitted_at: "2026-12-12T10:00:00Z",
        }),
        review(4, { state: "PENDING", submitted_at: null, commit_id: null }),
      ]),
      compare(OLD, "ahead"),
    ]);
    const { client, seen } = recordingClient();
    const ctx = await fetchReviewContext(client, REF, HEAD, "Alex-Rivera");
    expect(ctx).toEqual({
      lastReview: { id: 2, commitId: OLD, submittedAt: "2026-12-10T10:00:00Z" },
      sinceLastUsable: true,
    });
    expect(seen.every((r) => r.method === "GET")).toBe(true);
  });

  it.each([
    ["ahead", 200, true],
    ["identical", 200, true],
    ["diverged", 200, false],
    ["behind", 200, false],
    ["", 404, false],
    ["", 422, false],
  ])("compare %j answering %i is usable: %s", async (status, code, usable) => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [review(2)]),
      compare(OLD, status, code),
    ]);
    const ctx = await fetchReviewContext(
      recordingClient().client,
      REF,
      HEAD,
      "alex-rivera",
    );
    expect(ctx.sinceLastUsable).toBe(usable);
  });

  it("has no last review for none, and does not compare when the review is on the head itself", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [
        review(4, { state: "PENDING", submitted_at: null, commit_id: null }),
      ]),
    ]);
    expect(
      await fetchReviewContext(
        recordingClient().client,
        REF,
        HEAD,
        "alex-rivera",
      ),
    ).toEqual({
      lastReview: null,
      sinceLastUsable: false,
    });
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [
        review(2, { commit_id: HEAD }),
      ]),
    ]);
    const { client, seen } = recordingClient();
    const ctx = await fetchReviewContext(client, REF, HEAD, "alex-rivera");
    expect(ctx).toMatchObject({
      lastReview: { commitId: HEAD },
      sinceLastUsable: false,
    });
    expect(seen).toHaveLength(1);
  });

  it("raises a rate limit and never swallows it as an unusable range", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [review(2)]),
      answer(
        { method: "GET", path: `/repos/acme-co/shop/compare/${OLD}...${HEAD}` },
        { message: "limit" },
        { status: 403, headers: { "x-ratelimit-remaining": "0" } },
      ),
    ]);
    await expect(
      fetchReviewContext(recordingClient().client, REF, HEAD, "alex-rivera"),
    ).rejects.toMatchObject({ code: "rate_limited" });
  });
});
