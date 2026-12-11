import { z } from "zod";
import { now } from "@/server/clock";
import type { GithubClient } from "../client";
import { GithubError, toGithubError } from "../errors";
import { viewerSchema } from "../schemas";

export type Viewer = {
  login: string;
  /** The classic token's scopes from x-oauth-scopes, lower-cased; empty for a fine-grained token. */
  scopes: string[];
  tokenKind: "classic" | "fine_grained";
};

/** GET /user: who the token belongs to and what it may do. */
export async function getViewer(client: GithubClient): Promise<Viewer> {
  let response;
  try {
    response = await client.request("GET /user");
  } catch (error) {
    throw toGithubError(error, now());
  }
  const parsed = viewerSchema.safeParse(response.data);
  if (!parsed.success) throw new GithubError("unknown");
  const scopeHeader = Object.entries(response.headers).find(
    ([key]) => key.toLowerCase() === "x-oauth-scopes",
  )?.[1];
  // A fine-grained token has no x-oauth-scopes header at all; a classic token always has one.
  if (scopeHeader === undefined) {
    return { login: parsed.data.login, scopes: [], tokenKind: "fine_grained" };
  }
  const scopes = z
    .string()
    .parse(String(scopeHeader))
    .split(",")
    .map((scope) => scope.trim().toLowerCase())
    .filter(Boolean);
  return { login: parsed.data.login, scopes, tokenKind: "classic" };
}
