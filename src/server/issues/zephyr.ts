import { createHash, createHmac } from "node:crypto";
import type { z } from "zod";
import type { ZephyrCredentials } from "@/lib/env";
import type { LoadedIssue } from "@/lib/issues/schema";
import type { JiraRequest } from "./client";
import { plain } from "./plain";
import { stepsSchema, type ZephyrStep } from "./schemas";

// Zephyr Squad Cloud test steps (specs/011-linked-issues/research.md R3). Read-only GETs, signed with an
// Atlassian Connect JWT. Paths, headers and paging are those of the user's `fetch-testcase.mjs`.

const PAGE = 50;
const MAX_STEPS = 200;
const TOKEN_SECONDS = 180;

export class ZephyrError extends Error {
  constructor(readonly code: "unavailable") {
    super(code);
    this.name = "ZephyrError";
  }
}

const rfc3986 = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const queryString = (query: Record<string, string>) =>
  Object.keys(query)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(query[k])}`)
    .join("&");

const b64url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** `path` is relative to the Zephyr base URL; `qsh` hashes `GET&path&sorted-query`. */
export function zephyrJwt(
  { accessKey, secretKey }: Omit<ZephyrCredentials, "baseUrl">,
  accountId: string,
  path: string,
  query: Record<string, string>,
  now = Math.floor(Date.now() / 1000),
): string {
  const qsh = createHash("sha256")
    .update(`GET&${path}&${queryString(query)}`)
    .digest("hex");
  const head = b64url({ alg: "HS256", typ: "JWT" });
  const body = b64url({
    sub: accountId,
    qsh,
    iss: accessKey,
    iat: now,
    exp: now + TOKEN_SECONDS,
  });
  const signature = createHmac("sha256", secretKey)
    .update(`${head}.${body}`)
    .digest("base64url");
  return `${head}.${body}.${signature}`;
}

export type StepsInput = {
  issueId: string;
  projectId: string;
  accountId: string;
  credentials: ZephyrCredentials;
};

export async function getTestSteps(
  { issueId, projectId, accountId, credentials }: StepsInput,
  request: JiraRequest = {},
): Promise<NonNullable<LoadedIssue["steps"]>> {
  const send = request.deps?.fetch ?? fetch;

  /** Null on 404, so the caller can fall back to API 1.0. */
  const get = async (
    version: "1.0" | "2.0",
    query: Record<string, string>,
  ): Promise<z.infer<typeof stepsSchema> | null> => {
    const path = `/public/rest/api/${version}/teststep/${encodeURIComponent(issueId)}`;
    const response = await send(
      `${credentials.baseUrl}${path}?${queryString(query)}`,
      {
        method: "GET",
        headers: {
          authorization: `JWT ${zephyrJwt(credentials, accountId, path, query)}`,
          zapiAccessKey: credentials.accessKey,
          accept: "application/json",
          "user-agent": "GithubSanctum",
        },
        signal: request.signal,
        redirect: "error",
      },
    );
    if (response.status === 404) return null;
    if (!response.ok) throw new ZephyrError("unavailable");
    return stepsSchema.parse(await response.json());
  };

  const all: ZephyrStep[] = [];
  while (all.length < MAX_STEPS) {
    const page = await get("2.0", {
      projectId,
      offset: String(all.length),
      limit: String(PAGE),
    });
    if (!page) {
      if (all.length > 0) throw new ZephyrError("unavailable");
      const old = await get("1.0", { projectId });
      if (!old) throw new ZephyrError("unavailable");
      all.push(...old.steps);
      break;
    }
    all.push(...page.steps);
    if (!page.steps.length || page.total === undefined) break;
    if (all.length >= page.total) break;
  }

  const text = (value: string | null | undefined) =>
    plain(value).slice(0, 2048);
  return all
    .sort((a, b) => (a.orderId ?? 0) - (b.orderId ?? 0))
    .slice(0, MAX_STEPS)
    .map((s, i) => ({
      index: i + 1,
      step: text(s.step),
      data: text(s.data),
      result: text(s.result),
    }));
}
