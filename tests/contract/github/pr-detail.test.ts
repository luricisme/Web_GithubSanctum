import { describe, expect, it } from "vitest";
import { fetchPrDetail } from "@/server/github";
import { recordingClient } from "../../support/github-test-client";

// Contract tests for the PR detail operation, replayed from the generated fixtures
// (tests/support/build-pr-fixtures.ts; contracts/github-operations.md, "Contract tests" 1).

async function load(owner: string, repo: string, number: number) {
  const { client, seen } = recordingClient();
  const result = await fetchPrDetail(client, { owner, repo, number });
  if (result.kind !== "open") throw new Error(`expected an open PR`);
  return { detail: result.detail, partial: result.partial, seen };
}

describe("F1 (billing-api#482, mine)", () => {
  it("maps the header", async () => {
    const { detail } = await load("lumen-works", "billing-api", 482);
    expect(detail).toMatchObject({
      nodeId: "PR_mine-01",
      owner: "lumen-works",
      repo: "billing-api",
      number: 482,
      title: "Add proration for mid-cycle plan changes",
      url: "https://github.com/lumen-works/billing-api/pull/482",
      state: "open",
      isDraft: false,
      isFork: false,
      author: "alex-rivera",
      base: "main",
      head: "feature/mine-01",
      ci: "failing",
      review: "changes_requested",
      viewerLogin: "alex-rivera",
      timelineTruncated: false,
      filesTruncated: false,
      threadsTruncated: false,
    });
    expect(detail.body).toContain("Adds proration");
    expect(detail.headOid).toMatch(/^c[0-9a-f]{39}$/);
  });

  it("keeps every timeline kind once, in time order", async () => {
    const { detail } = await load("lumen-works", "billing-api", 482);
    expect(detail.timeline.map((entry) => entry.kind)).toEqual([
      "commit",
      "commit",
      "review",
      "comment",
      "comment",
      "review",
      "commit",
      "comment",
      "review",
    ]);
    const ids = detail.timeline.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);

    const review = detail.timeline.find((entry) => entry.id === "PRR_f1_1");
    expect(review).toMatchObject({
      kind: "review",
      author: "priya-nair",
      verdict: "changes_requested",
      body: "Close. Please address the inline comments.",
      lineComments: 6,
    });
    const empty = detail.timeline.find((entry) => entry.id === "PRR_f1_2");
    expect(empty).toMatchObject({ verdict: "commented", body: "" });
    const commit = detail.timeline.find((entry) => entry.id === "PRC_f1_1");
    expect(commit).toMatchObject({
      kind: "commit",
      headline: "Add proration for mid-cycle plan changes",
      author: "alex-rivera",
    });
    const times = detail.timeline.map((entry) =>
      Date.parse(
        entry.kind === "review"
          ? entry.submittedAt
          : entry.kind === "commit"
            ? entry.authoredAt
            : entry.createdAt,
      ),
    );
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  it("maps threads in every state with the numbers the inbox row shows", async () => {
    const { detail } = await load("lumen-works", "billing-api", 482);
    expect(detail.threads).toHaveLength(8);
    expect(detail.threads.filter((t) => !t.isResolved)).toHaveLength(6);
    expect(detail.threads.filter((t) => t.isResolved)).toHaveLength(2);
    expect(detail.threads.filter((t) => t.isOutdated)).toHaveLength(1);

    const outdated = detail.threads.find((t) => t.id === "PRT_f1_6");
    expect(outdated).toMatchObject({
      line: null,
      originalLine: 12,
      isOutdated: true,
      isResolved: false,
    });
    expect(outdated?.diffHunk).toContain("@@ -8,4 +8,4 @@");

    const range = detail.threads.find((t) => t.id === "PRT_f1_2");
    expect(range).toMatchObject({ line: 10, startLine: 8, side: "right" });
    expect(range?.comments[0].body).toContain("```suggestion");

    const left = detail.threads.find((t) => t.id === "PRT_f1_3");
    expect(left).toMatchObject({ side: "left", line: 9 });

    const resolved = detail.threads.find((t) => t.id === "PRT_f1_7");
    expect(resolved).toMatchObject({
      isResolved: true,
      resolvedBy: "priya-nair",
    });
    expect(resolved?.comments).toHaveLength(2);

    const long = detail.threads.find((t) => t.id === "PRT_f1_5");
    expect(long?.comments).toHaveLength(50);
    expect(long?.commentsTotal).toBe(60);
  });

  it("maps the changed files with their patch and blob sha", async () => {
    const { detail } = await load("lumen-works", "billing-api", 482);
    expect(detail.files.map((file) => file.path)).toEqual([
      "src/proration/calc.ts",
      "src/proration/calc.test.ts",
      "src/billing/plan-change.ts",
      "docs/proration.md",
    ]);
    expect(detail.files[1]).toMatchObject({ changeType: "added" });
    for (const file of detail.files) {
      expect(file.sha).toMatch(/^[0-9a-f]{40}$/);
      expect(file.diff.kind).toBe("text");
    }
    const total = detail.files.reduce((sum, file) => sum + file.additions, 0);
    expect(detail.totals).toEqual({
      files: 4,
      additions: total,
      deletions: detail.files.reduce((sum, file) => sum + file.deletions, 0),
    });
  });

  it("sends only reads: GraphQL queries and one GET for the files", async () => {
    const { seen } = await load("lumen-works", "billing-api", 482);
    for (const request of seen) {
      if (request.method === "POST") {
        expect(request.path).toBe("/graphql");
        expect(request.graphqlQuery).toMatch(/^\s*query\b/);
      } else {
        expect(request.method).toBe("GET");
      }
    }
    expect(seen.some((r) => r.path.endsWith("/pulls/482/files"))).toBe(true);
  });
});

describe("F2 (web-app#1207, a fork PR awaiting my review)", () => {
  it("reads a fork PR like any other and keeps the review kinds", async () => {
    const { detail } = await load("lumen-works", "web-app", 1207);
    expect(detail).toMatchObject({
      nodeId: "PR_review-01",
      isFork: true,
      author: "priya-nair",
      review: "pending",
      ci: "passing",
    });
    // The pending review (mine) is dropped, the dismissed one is kept.
    const verdicts = detail.timeline
      .filter((entry) => entry.kind === "review")
      .map((entry) => (entry.kind === "review" ? entry.verdict : ""));
    expect(verdicts).toEqual(["commented", "dismissed"]);
    // A comment by a deleted user shows as "ghost".
    const ghost = detail.timeline.find((entry) => entry.id === "IC_f2_1");
    expect(ghost).toMatchObject({ kind: "comment", author: "ghost" });
  });

  it("explains each kind of file with a reason instead of a patch", async () => {
    const { detail } = await load("lumen-works", "web-app", 1207);
    const byPath = new Map(detail.files.map((file) => [file.path, file]));

    expect(byPath.get("src/checkout/legacy-validate.ts")?.changeType).toBe(
      "deleted",
    );
    expect(byPath.get("src/checkout/schema.ts")?.changeType).toBe("added");

    const renamed = byPath.get("src/checkout/Field.tsx");
    expect(renamed).toMatchObject({
      changeType: "renamed",
      previousPath: "src/checkout/Input.tsx",
    });
    expect(renamed?.diff.kind).toBe("text");

    expect(byPath.get("src/checkout/types.ts")).toMatchObject({
      changeType: "renamed",
      previousPath: "src/checkout/model.ts",
      diff: { kind: "none", reason: "renamed_only" },
    });
    expect(byPath.get("assets/checkout-banner.png")?.diff).toEqual({
      kind: "none",
      reason: "binary_or_empty",
    });
    expect(byPath.get("src/checkout/.gitkeep")?.diff).toEqual({
      kind: "none",
      reason: "binary_or_empty",
    });
    expect(byPath.get("generated/schema.gen.ts")?.diff).toEqual({
      kind: "none",
      reason: "too_large",
    });
    expect(detail.files).toHaveLength(14);
  });

  it("keeps a thread on a path that is not among the files", async () => {
    const { detail } = await load("lumen-works", "web-app", 1207);
    const orphan = detail.threads.find(
      (t) => t.path === "src/checkout/Old.tsx",
    );
    expect(orphan).toBeDefined();
    expect(
      detail.files.some((file) => file.path === "src/checkout/Old.tsx"),
    ).toBe(false);
    expect(detail.threads.filter((t) => !t.isResolved)).toHaveLength(4);
  });
});

describe("F3 (web-app#479, hostile text)", () => {
  it("keeps GitHub's text but strips control characters and cuts a huge body", async () => {
    const { detail } = await load("lumen-works", "web-app", 479);
    // The text itself is kept for the Markdown renderer to make harmless.
    expect(detail.body).toContain("<script>window.__pwned = 1</script>");
    expect(detail.body).toContain("javascript:window.__pwned=1");
    // Control characters are removed; newlines stay.
    expect(detail.body).not.toMatch(/[\u0000-\u0008\u000B-\u001F]/);
    expect(detail.body).toContain("\n");
    // 100 KB of text is cut at 65,536 characters and flagged.
    expect(detail.body.length).toBeLessThanOrEqual(65_536);
    expect(detail.bodyTruncated).toBe(true);
  });

  it("keeps odd authors and paths for the page to escape", async () => {
    const { detail } = await load("lumen-works", "web-app", 479);
    const authors = detail.timeline.map((entry) => entry.author);
    expect(authors).toContain("ev\u200Bil");
    expect(authors).toContain("admin\u202E");
    expect(detail.files[0].path).toBe("src/\u202Egnp.js");
    expect(detail.files[1].path.length).toBeGreaterThan(200);
  });

  it("turns an address that is not on github.com into no link", async () => {
    const { detail } = await load("lumen-works", "web-app", 479);
    expect(detail.url).toBe("https://github.com/lumen-works/web-app/pull/479");
    for (const entry of detail.timeline) {
      expect(
        entry.url === null || entry.url.startsWith("https://github.com/"),
      ).toBe(true);
    }
  });
});
