import { describe, expect, it } from "vitest";
import { fetchPrDetail } from "@/server/github";
import { detailFixture } from "../../support/build-pr-fixtures";
import { useFixtures } from "../../support/msw-server";
import { recordingClient } from "../../support/github-test-client";

// A merged or closed PR gives `ended` and no content (spec FR-004; contracts/github-operations.md,
// "Contract tests" 4).

const ref = { owner: "harbor-co", repo: "atlas", number: 475 };

describe("ended pull requests", () => {
  it("answers merged for the recorded merged PR, with no content and no files request", async () => {
    const { client, seen } = recordingClient();
    const result = await fetchPrDetail(client, ref);
    expect(result).toEqual({
      kind: "ended",
      state: "merged",
      url: "https://github.com/harbor-co/atlas/pull/475",
    });
    // The files are not read for a PR that is not shown.
    expect(seen.some((r) => r.path.endsWith("/files"))).toBe(false);
  });

  it("answers closed for a CLOSED PR", async () => {
    useFixtures([
      detailFixture("harbor-co", "atlas", 475, {
        id: "PR_closed",
        number: 475,
        title: "x",
        url: "https://github.com/harbor-co/atlas/pull/475",
        state: "CLOSED",
        merged: false,
      }),
    ]);
    const { client } = recordingClient();
    expect(await fetchPrDetail(client, ref)).toMatchObject({
      kind: "ended",
      state: "closed",
    });
  });

  it("treats an unknown state as closed, never as live", async () => {
    useFixtures([
      detailFixture("harbor-co", "atlas", 475, {
        id: "PR_x",
        number: 475,
        title: "x",
        url: "https://github.com/harbor-co/atlas/pull/475",
        state: "SOMETHING_NEW",
      }),
    ]);
    const { client } = recordingClient();
    expect(await fetchPrDetail(client, ref)).toMatchObject({
      kind: "ended",
      state: "closed",
    });
  });

  it("gives no link when the address is not on github.com", async () => {
    useFixtures([
      detailFixture("harbor-co", "atlas", 475, {
        id: "PR_x",
        number: 475,
        title: "x",
        url: "https://evil.example/pull/1",
        state: "MERGED",
      }),
    ]);
    const { client } = recordingClient();
    expect(await fetchPrDetail(client, ref)).toEqual({
      kind: "ended",
      state: "merged",
      url: null,
    });
  });
});
