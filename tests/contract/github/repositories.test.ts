import { describe, expect, it } from "vitest";
import { listAccessibleRepositories } from "@/server/github";
import { ssoOrganizationsFrom } from "@/server/github/operations/repositories";
import { useFixtures } from "../../support/msw-server";
import { answer, recordingClient } from "../../support/github-test-client";

describe("listAccessibleRepositories", () => {
  it("fetches every page: 100 then 12 repositories", async () => {
    const { client, seen } = recordingClient();
    const { repositories, ssoOrganizations } =
      await listAccessibleRepositories(client);
    expect(repositories).toHaveLength(112);
    expect(ssoOrganizations).toEqual([]);
    expect(seen.map((r) => r.path)).toEqual(["/user/repos", "/user/repos"]);
    expect(repositories[0]).toEqual({
      owner: "octo-dev",
      name: "storefront",
      isPrivate: false,
      isArchived: false,
    });
    const owners = new Set(repositories.map((r) => r.owner));
    expect([...owners].sort()).toEqual([
      "acme-tools",
      "acme-web",
      "northwind",
      "octo-dev",
    ]);
  });

  it("returns the organisation ids GitHub says it left out", async () => {
    useFixtures([
      answer({ method: "GET", path: "/user/repos", query: { page: "2" } }, [], {
        headers: { "x-github-sso": "partial-results; organizations=1001,1002" },
      }),
    ]);
    const { client } = recordingClient();
    const result = await listAccessibleRepositories(client);
    expect(result.ssoOrganizations).toEqual(["1001", "1002"]);
    expect(result.repositories).toHaveLength(100);
  });

  it("raises unknown for an unexpected shape", async () => {
    useFixtures([
      answer(
        { method: "GET", path: "/user/repos", query: { page: "1" } },
        { not: "a list" },
      ),
    ]);
    const { client } = recordingClient();
    await expect(listAccessibleRepositories(client)).rejects.toMatchObject({
      code: "unknown",
    });
  });
});

describe("ssoOrganizationsFrom", () => {
  it("keeps ids only and ignores the other forms of the header", () => {
    expect(
      ssoOrganizationsFrom({
        "X-GitHub-SSO": "partial-results; organizations=1,2",
      }),
    ).toEqual(["1", "2"]);
    expect(
      ssoOrganizationsFrom({
        "x-github-sso": "required; url=https://example.test/x",
      }),
    ).toEqual([]);
    expect(ssoOrganizationsFrom({})).toEqual([]);
  });
});
