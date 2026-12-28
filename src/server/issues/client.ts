import type { z } from "zod";
import {
  getJiraCredentials,
  type JiraCredentials,
  type ZephyrCredentials,
} from "@/lib/env";

// The transport of the Jira module (specs/011-linked-issues/contracts/jira-module.md, "Transport"). Every
// request is a GET to a PATH under the one base URL from the gitignored .env; the credentials are used
// here to build the Basic header and go nowhere else. No value is put in an error or a log.

export type JiraErrorCode =
  | "not_configured"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "unavailable"
  | "timed_out"
  | "cancelled";

export class JiraError extends Error {
  constructor(readonly code: JiraErrorCode) {
    super(code);
    this.name = "JiraError";
  }
}

export type JiraDeps = {
  fetch?: typeof fetch;
  /** Tests: a ready credential set, instead of reading `.env`. */
  credentials?: JiraCredentials;
  zephyr?: ZephyrCredentials;
};

export type JiraRequest = { signal?: AbortSignal; deps?: JiraDeps };

function credentialsOf(deps?: JiraDeps): JiraCredentials {
  if (deps?.credentials) return deps.credentials;
  const found = getJiraCredentials();
  if ("missing" in found) throw new JiraError("not_configured");
  return found;
}

const abortCode = (signal?: AbortSignal): JiraErrorCode =>
  signal?.reason === "timed_out" ? "timed_out" : "cancelled";

/** GET `path` (must start with one `/`) and parse the JSON body with `schema`. Throws `JiraError`. */
export async function jiraGetJson<T>(
  path: string,
  schema: z.ZodType<T>,
  request: JiraRequest = {},
): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//"))
    throw new Error(
      `jiraGetJson takes a path such as "/rest/api/2/myself"; got "${path}"`,
    );
  const { baseUrl, email, apiToken } = credentialsOf(request.deps);
  const send = request.deps?.fetch ?? fetch;
  let response: Response;
  try {
    response = await send(`${baseUrl}${path}`, {
      method: "GET",
      headers: {
        authorization: `Basic ${Buffer.from(`${email}:${apiToken}`).toString("base64")}`,
        accept: "application/json",
        "user-agent": "GithubSanctum",
      },
      signal: request.signal,
      redirect: "error",
    });
  } catch {
    throw new JiraError(
      request.signal?.aborted ? abortCode(request.signal) : "unavailable",
    );
  }
  if (response.status === 401) throw new JiraError("unauthorized");
  if (response.status === 403) throw new JiraError("forbidden");
  if (response.status === 404) throw new JiraError("not_found");
  if (!response.ok) throw new JiraError("unavailable");
  let body: unknown;
  try {
    body = JSON.parse(await response.text());
  } catch {
    throw new JiraError(
      request.signal?.aborted ? abortCode(request.signal) : "unavailable",
    );
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new JiraError("unavailable");
  return parsed.data;
}
