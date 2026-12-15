import { describe, expect, it } from "vitest";
import { fetchPendingReview } from "@/server/github";
import { useFixtures } from "../../support/msw-server";
import { answer, recordingClient } from "../../support/github-test-client";

// fetchPendingReview (specs/007-ai-review-line-comments/contracts/github-review-operations.md): my own
// PENDING review and its comments; only GET.

const REF = { owner: "acme-co", repo: "shop", number: 7 };
const REVIEWS = "/repos/acme-co/shop/pulls/7/reviews";
const HEAD = "a".repeat(40);

const review = (id: number, state: string, login = "alex-rivera") => ({
  id,
  user: { login },
  state,
  submitted_at: state === "PENDING" ? null : "2026-12-10T10:00:00Z",
  commit_id: HEAD,
  body: id === 31 ? "My notes so far." : "",
  html_url: `https://github.com/acme-co/shop/pull/7#pullrequestreview-${id}`,
});

const comment = (n: number, over: Record<string, unknown> = {}) => ({
  node_id: `PRRC_${n}`,
  path: "src/a.ts",
  line: n * 2,
  original_line: n * 2,
  start_line: null,
  side: "RIGHT",
  body: `Pending comment ${n}`,
  commit_id: HEAD,
  ...over,
});

describe("fetchPendingReview", () => {
  it("returns only my pending review with its comments, and sends only GET", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [
        review(10, "APPROVED"),
        review(20, "PENDING", "someone-else"),
        review(31, "PENDING"),
      ]),
      answer({ method: "GET", path: `${REVIEWS}/31/comments` }, [
        comment(1),
        comment(2, { start_line: 2, side: "LEFT" }),
      ]),
    ]);
    const { client, seen } = recordingClient();
    const pending = await fetchPendingReview(client, REF, "Alex-Rivera");
    expect(pending).toMatchObject({ reviewId: 31, body: "My notes so far." });
    expect(pending?.comments).toEqual([
      {
        nodeId: "PRRC_1",
        path: "src/a.ts",
        line: 2,
        startLine: null,
        side: "RIGHT",
        body: "Pending comment 1",
        commitId: HEAD,
        outdated: false,
      },
      {
        nodeId: "PRRC_2",
        path: "src/a.ts",
        line: 4,
        startLine: 2,
        side: "LEFT",
        body: "Pending comment 2",
        commitId: HEAD,
        outdated: false,
      },
    ]);
    expect(seen.every((r) => r.method === "GET")).toBe(true);
  });

  it("returns null when I have no pending review", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [review(10, "APPROVED")]),
    ]);
    expect(
      await fetchPendingReview(recordingClient().client, REF, "alex-rivera"),
    ).toBeNull();
  });

  it("keeps an outdated comment at its original line and leaves out one with no usable position", async () => {
    useFixtures([
      answer({ method: "GET", path: REVIEWS }, [review(31, "PENDING")]),
      answer({ method: "GET", path: `${REVIEWS}/31/comments` }, [
        comment(1, { line: null, original_line: 9 }),
        comment(2, { line: null, original_line: null }),
        comment(3, { path: "../escape" }),
        comment(4, { commit_id: null }),
      ]),
    ]);
    const pending = await fetchPendingReview(
      recordingClient().client,
      REF,
      "alex-rivera",
    );
    expect(
      pending?.comments.map((c) => [c.nodeId, c.line, c.outdated]),
    ).toEqual([["PRRC_1", 9, true]]);
  });

  it("rejects an answer it cannot read as unknown", async () => {
    useFixtures([answer({ method: "GET", path: REVIEWS }, { nope: true })]);
    await expect(
      fetchPendingReview(recordingClient().client, REF, "alex-rivera"),
    ).rejects.toMatchObject({ code: "unknown" });
  });
});
