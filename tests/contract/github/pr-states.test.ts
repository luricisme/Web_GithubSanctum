import { describe, expect, it } from "vitest";
import { fetchPrStates } from "@/server/github";
import { isReadOnlyGraphql } from "../../support/fixtures";
import { useFixtures } from "../../support/msw-server";
import {
  answer,
  graphqlRequest,
  recordingClient,
} from "../../support/github-test-client";

// fetchPrStates (specs/007-ai-review-line-comments/contracts/github-review-operations.md): the state of
// PRs by node id, for the daily reconcile of drafts. A GraphQL query only; at most 50 ids a call.

const node = (id: string, state: string) => ({ id, state });

describe("fetchPrStates", () => {
  it("maps open, merged and closed and ignores a node that is not a PR", async () => {
    useFixtures([
      answer(graphqlRequest("PrStates"), {
        data: {
          nodes: [
            node("A", "OPEN"),
            node("B", "MERGED"),
            node("C", "CLOSED"),
            {},
            null,
          ],
        },
      }),
    ]);
    const { client, seen } = recordingClient();
    expect(await fetchPrStates(client, ["A", "B", "C", "D", "E"])).toEqual({
      A: "open",
      B: "merged",
      C: "closed",
    });
    expect(seen).toHaveLength(1);
    expect(isReadOnlyGraphql(seen[0].graphqlQuery)).toBe(true);
  });

  it("asks at most 50 ids at a time", async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `ID${i}`);
    const asked: number[] = [];
    useFixtures([answer(graphqlRequest("PrStates"), { data: { nodes: [] } })]);
    const { client, seen } = recordingClient();
    const spy = client.graphql.bind(client);
    client.graphql = async (query, variables) => {
      asked.push(((variables as { ids: string[] }).ids ?? []).length);
      return spy(query, variables);
    };
    await fetchPrStates(client, ids);
    expect(asked).toEqual([50, 50, 20]);
    expect(seen).toHaveLength(3);
  });

  it("asks nothing for no ids and fails as unknown on a shape it cannot read", async () => {
    const { client, seen } = recordingClient();
    expect(await fetchPrStates(client, [])).toEqual({});
    expect(seen).toHaveLength(0);
    useFixtures([
      answer(graphqlRequest("PrStates"), { data: { nodes: "nope" } }),
    ]);
    await expect(
      fetchPrStates(recordingClient().client, ["A"]),
    ).rejects.toMatchObject({ code: "unknown" });
  });
});
