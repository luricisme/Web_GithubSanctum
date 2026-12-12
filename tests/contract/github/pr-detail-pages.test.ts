import { describe, expect, it } from "vitest";
import { fetchPrDetail } from "@/server/github";
import {
  commitItem,
  detailFixture,
  filesFixtures,
  issueComment,
  oid,
  prNode,
  restFile,
  thread,
  threadComment,
  threadsFollowUp,
  timelineFollowUp,
} from "../../support/build-pr-fixtures";
import { useFixtures } from "../../support/msw-server";
import { recordingClient } from "../../support/github-test-client";

// Paging of the timeline and of the review threads, and the limits that set `*Truncated`
// (contracts/github-operations.md, "Contract tests" 2).

const OWNER = "paging-co";
const REPO = "paged";
const ID = "PR_paged";

const item = (index: number) =>
  index % 2 === 0
    ? issueComment(
        `IC_p_${index}`,
        "tomas-berg",
        `2026-12-09T${String(8 + (Math.floor(index / 60) % 12)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}:00Z`,
        `Comment ${index}`,
      )
    : commitItem(
        `PRC_p_${index}`,
        oid(index),
        `Commit ${index}`,
        `2026-12-09T${String(8 + (Math.floor(index / 60) % 12)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}:00Z`,
        "priya-nair",
      );

const threadAt = (index: number) =>
  thread({
    id: `PRT_p_${index}`,
    path: "src/a.ts",
    line: 1 + (index % 50),
    comments: [
      threadComment(
        `TC_p_${index}`,
        "tomas-berg",
        "2026-12-09T10:00:00Z",
        `Thread ${index}`,
        "@@ -1,1 +1,1 @@\n+x",
      ),
    ],
  });

const slice = <T>(make: (i: number) => T, from: number, to: number): T[] =>
  Array.from({ length: to - from }, (_, k) => make(from + k));

function fixturesFor(options: {
  timelineTotal: number;
  threadsTotal: number;
  timelinePages?: number;
  threadsPages?: number;
}) {
  const timelinePages =
    options.timelinePages ?? Math.ceil(options.timelineTotal / 100);
  const threadsPages =
    options.threadsPages ?? Math.ceil(options.threadsTotal / 100);
  const fixtures = [
    detailFixture(
      OWNER,
      REPO,
      1,
      prNode({
        id: ID,
        number: 1,
        title: "Paged",
        owner: OWNER,
        repo: REPO,
        author: "priya-nair",
        timeline: slice(item, 0, Math.min(100, options.timelineTotal)),
        timelineTotal: options.timelineTotal,
        timelineNext: timelinePages > 1 ? "t1" : null,
        threads: slice(threadAt, 0, Math.min(100, options.threadsTotal)),
        threadsTotal: options.threadsTotal,
        threadsNext: threadsPages > 1 ? "r1" : null,
      }),
    ),
    ...filesFixtures(OWNER, REPO, 1, [
      restFile({ filename: "src/a.ts", patch: "@@ -1,1 +1,1 @@\n+x" }),
    ]),
  ];
  for (let page = 1; page < timelinePages; page += 1) {
    const from = page * 100;
    const to = Math.min(from + 100, options.timelineTotal);
    const more = page + 1 < timelinePages ? `t${page + 1}` : null;
    fixtures.push(
      timelineFollowUp(ID, `t${page}`, slice(item, from, to), more),
    );
  }
  for (let page = 1; page < threadsPages; page += 1) {
    const from = page * 100;
    const to = Math.min(from + 100, options.threadsTotal);
    const more = page + 1 < threadsPages ? `r${page + 1}` : null;
    fixtures.push(
      threadsFollowUp(ID, `r${page}`, slice(threadAt, from, to), more),
    );
  }
  return fixtures;
}

async function load() {
  const { client } = recordingClient();
  const result = await fetchPrDetail(client, {
    owner: OWNER,
    repo: REPO,
    number: 1,
  });
  if (result.kind !== "open") throw new Error("expected an open PR");
  return result.detail;
}

describe("paging", () => {
  it("follows the cursors of a PR with 230 timeline items and 130 threads", async () => {
    useFixtures(fixturesFor({ timelineTotal: 230, threadsTotal: 130 }));
    const detail = await load();
    expect(detail.timeline).toHaveLength(230);
    expect(new Set(detail.timeline.map((e) => e.id)).size).toBe(230);
    expect(detail.threads).toHaveLength(130);
    expect(detail.timelineTruncated).toBe(false);
    expect(detail.threadsTruncated).toBe(false);
  });

  it("sets timelineTruncated at 1,000 items when GitHub has more", async () => {
    // Eleven pages exist (1,100 items); the operation stops after ten.
    useFixtures(fixturesFor({ timelineTotal: 1100, threadsTotal: 5 }));
    const detail = await load();
    expect(detail.timeline).toHaveLength(1000);
    expect(detail.timelineTruncated).toBe(true);
    expect(detail.threadsTruncated).toBe(false);
  });

  it("does not flag exactly 1,000 items as truncated", async () => {
    useFixtures(fixturesFor({ timelineTotal: 1000, threadsTotal: 5 }));
    const detail = await load();
    expect(detail.timeline).toHaveLength(1000);
    expect(detail.timelineTruncated).toBe(false);
  });

  it("sets threadsTruncated at 500 threads when GitHub has more", async () => {
    useFixtures(fixturesFor({ timelineTotal: 5, threadsTotal: 560 }));
    const detail = await load();
    expect(detail.threads).toHaveLength(500);
    expect(detail.threadsTruncated).toBe(true);
    expect(detail.timelineTruncated).toBe(false);
  });
});
