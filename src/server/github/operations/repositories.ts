import { now } from "@/server/clock";
import type { GithubClient } from "../client";
import { GithubError, toGithubError } from "../errors";
import { repositoryListSchema } from "../schemas";

export type AccessibleRepository = {
  owner: string;
  name: string;
  isPrivate: boolean;
  isArchived: boolean;
};

const PAGE_SIZE = 100;
const MAX_PAGES = 50;

/** Organisation ids from `x-github-sso: partial-results; organizations=1,2`; ids only. */
export function ssoOrganizationsFrom(
  headers: Record<string, string | number | undefined>,
): string[] {
  const value = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === "x-github-sso",
  )?.[1];
  if (typeof value !== "string") return [];
  const match = /organizations=([\d,]+)/.exec(value);
  return match ? match[1].split(",").filter(Boolean) : [];
}

/**
 * GET /user/repos, every page, owner and name only. Repositories of organisations that require
 * SAML authorisation are omitted by GitHub; their ids come back in `ssoOrganizations`.
 */
export async function listAccessibleRepositories(
  client: GithubClient,
): Promise<{
  repositories: AccessibleRepository[];
  ssoOrganizations: string[];
}> {
  const repositories: AccessibleRepository[] = [];
  const sso = new Set<string>();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    let response;
    try {
      response = await client.request("GET /user/repos", {
        per_page: PAGE_SIZE,
        page,
        affiliation: "owner,collaborator,organization_member",
      });
    } catch (error) {
      throw toGithubError(error, now());
    }
    ssoOrganizationsFrom(response.headers).forEach((id) => sso.add(id));
    const parsed = repositoryListSchema.safeParse(response.data);
    if (!parsed.success) throw new GithubError("unknown");
    for (const item of parsed.data) {
      repositories.push({
        owner: item.owner.login,
        name: item.name,
        isPrivate: item.private,
        isArchived: item.archived,
      });
    }
    if (parsed.data.length < PAGE_SIZE) break;
  }
  return { repositories, ssoOrganizations: [...sso] };
}
