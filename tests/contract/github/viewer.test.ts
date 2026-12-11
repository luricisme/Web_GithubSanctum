import { describe, expect, it } from "vitest";
import { GithubError, getViewer } from "@/server/github";
import { useFixtures } from "../../support/msw-server";
import {
  TEST_TOKEN,
  answer,
  recordingClient,
} from "../../support/github-test-client";

const USER = { method: "GET", path: "/user" } as const;

describe("getViewer (contracts/github-operations.md)", () => {
  it("reads a classic token's login and scopes from the recorded fixture", async () => {
    const { client } = recordingClient();
    const viewer = await getViewer(client);
    expect(viewer).toEqual({
      login: "octo-dev",
      scopes: ["read:org", "repo"],
      tokenKind: "classic",
    });
  });

  it("reports a fine-grained token, which has no scopes header", async () => {
    useFixtures([answer(USER, { login: "octo-dev" })]);
    const { client } = recordingClient();
    expect(await getViewer(client)).toMatchObject({
      tokenKind: "fine_grained",
      scopes: [],
    });
  });

  it("returns the scopes it has, so a caller can name a missing or extra one", async () => {
    useFixtures([
      answer(
        USER,
        { login: "octo-dev" },
        { headers: { "x-oauth-scopes": "repo, gist" } },
      ),
    ]);
    const { client } = recordingClient();
    expect((await getViewer(client)).scopes).toEqual(["repo", "gist"]);
  });

  it("raises token_rejected for a 401 and never leaks the token", async () => {
    useFixtures([
      answer(USER, { message: "Bad credentials" }, { status: 401 }),
    ]);
    const { client } = recordingClient();
    const error = await getViewer(client).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GithubError);
    expect((error as GithubError).code).toBe("token_rejected");
    expect(JSON.stringify(error)).not.toContain(TEST_TOKEN);
    expect((error as Error).message).not.toContain(TEST_TOKEN);
    expect((error as Error).message).not.toContain("Bad credentials");
  });

  it("raises unknown for an unexpected response shape", async () => {
    useFixtures([
      answer(USER, { nope: true }, { headers: { "x-oauth-scopes": "repo" } }),
    ]);
    const { client } = recordingClient();
    await expect(getViewer(client)).rejects.toMatchObject({ code: "unknown" });
  });
});
