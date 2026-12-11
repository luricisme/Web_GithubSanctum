import { describe, expect, it } from "vitest";
import { SAMPLE_NOW, SAMPLE_PRS } from "@/lib/inbox/sample-data";
import { fetchInboxPullRequests } from "@/server/github";
import {
  MARKUP_TITLE,
  SAMPLE_LOGIN,
  buildSampleFixtures,
} from "../support/seed-from-sample";
import { useFixtures } from "../support/msw-server";
import { recordingClient } from "../support/github-test-client";

describe("the fixture-stack seed (specs/003, ci-checks.md)", () => {
  it("serves every sample PR through the real fetch code, with every case present", async () => {
    useFixtures(buildSampleFixtures(new Date(SAMPLE_NOW)));
    const { client } = recordingClient();
    const { mine, review, partial } = await fetchInboxPullRequests(
      client,
      SAMPLE_LOGIN,
    );
    expect(partial).toEqual([]);

    const all = [...mine, ...review];
    const sampleMine = SAMPLE_PRS.filter((pr) => pr.tab === "mine");
    const sampleReview = SAMPLE_PRS.filter((pr) => pr.tab === "review");
    expect(mine).toHaveLength(sampleMine.length);
    // Every sample review PR, plus the seed-only markup PR.
    expect(review).toHaveLength(sampleReview.length + 1);

    expect(new Set(all.map((pr) => pr.ciState))).toEqual(
      new Set(["passing", "failing", "pending", "none"]),
    );
    expect(new Set(all.map((pr) => pr.reviewState))).toEqual(
      new Set(["approved", "changes_requested", "pending"]),
    );
    expect(all.some((pr) => pr.isDraft)).toBe(true);
    expect(review.some((pr) => pr.reviewReason === "reviewed_changed")).toBe(
      true,
    );
    expect(review.some((pr) => pr.reviewReason === "requested")).toBe(true);
    expect(all.some((pr) => pr.unresolvedThreads >= 100)).toBe(true);
    expect(all.some((pr) => pr.changedFiles >= 300)).toBe(true);
    expect(all.some((pr) => pr.title.length >= 120)).toBe(true);
    expect(all.some((pr) => pr.title === MARKUP_TITLE)).toBe(true);
  });

  it("keeps each sample PR's repository, number and age", async () => {
    useFixtures(buildSampleFixtures(new Date(SAMPLE_NOW)));
    const { client } = recordingClient();
    const { mine } = await fetchInboxPullRequests(client, SAMPLE_LOGIN);
    const sample = SAMPLE_PRS.find((pr) => pr.tab === "mine")!;
    const stored = mine.find((pr) => pr.number === sample.number)!;
    expect(`${stored.owner}/${stored.repo}`).toBe(
      `${sample.repository.owner}/${sample.repository.name}`,
    );
    expect(Date.parse(SAMPLE_NOW) - stored.updatedAt.getTime()).toBe(
      sample.updatedOffsetMinutes * 60_000,
    );
  });
});
