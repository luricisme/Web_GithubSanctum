import { errorCodeSchema, type ErrorCode } from "@/lib/inbox/messages";

// The closed set of failures a GitHub operation can raise (contracts/github-operations.md
// "Error set"). Only the code and, for a rate limit, the retry time are kept: no message from
// GitHub, no URL and no header ever leaves this module.

export type GithubErrorCode = Extract<
  ErrorCode,
  | "token_rejected"
  | "rate_limited"
  | "sso_required"
  | "github_unavailable"
  | "network"
  | "pr_not_found"
  | "unknown"
>;

export class GithubError extends Error {
  readonly code: GithubErrorCode;
  readonly retryAt?: Date;

  constructor(code: GithubErrorCode, retryAt?: Date) {
    // A fixed message: nothing from GitHub is ever put into an Error.
    super(`GitHub request failed: ${code}`);
    this.name = "GithubError";
    this.code = code;
    this.retryAt = retryAt;
  }
}

/** Whether a failure code is one of the codes this module can raise. */
export function isGithubErrorCode(value: unknown): value is GithubErrorCode {
  return (
    errorCodeSchema.safeParse(value).success &&
    [
      "token_rejected",
      "rate_limited",
      "sso_required",
      "github_unavailable",
      "network",
      "pr_not_found",
      "unknown",
    ].includes(value as string)
  );
}

type HeaderBag = Record<string, string | number | undefined> | undefined;

const header = (headers: HeaderBag, name: string): string | undefined => {
  if (!headers) return undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name && value !== undefined) return String(value);
  }
  return undefined;
};

const DEFAULT_RETRY_MS = 15 * 60 * 1000;

/** When a rate-limited request may be retried: retry-after, then the reset time, then 15 minutes. */
export function retryTime(headers: HeaderBag, now: Date): Date {
  const retryAfter = Number(header(headers, "retry-after"));
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    return new Date(now.getTime() + retryAfter * 1000);
  }
  const reset = Number(header(headers, "x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 0) {
    const at = new Date(reset * 1000);
    if (at.getTime() > now.getTime()) return at;
  }
  return new Date(now.getTime() + DEFAULT_RETRY_MS);
}

/** Turns an HTTP status and headers into a GithubError. */
export function classifyResponse(
  status: number,
  headers: HeaderBag,
  now: Date,
): GithubError {
  if (status === 401) return new GithubError("token_rejected");
  if (status === 429)
    return new GithubError("rate_limited", retryTime(headers, now));
  if (status === 403) {
    if (header(headers, "x-github-sso")?.startsWith("required")) {
      return new GithubError("sso_required");
    }
    if (
      header(headers, "x-ratelimit-remaining") === "0" ||
      header(headers, "retry-after") !== undefined
    ) {
      return new GithubError("rate_limited", retryTime(headers, now));
    }
    return new GithubError("unknown");
  }
  if (status >= 500) return new GithubError("github_unavailable");
  return new GithubError("unknown");
}

type Failure = {
  status?: number;
  response?: { headers?: HeaderBag };
  errors?: { type?: string }[];
  headers?: HeaderBag;
};

/**
 * Maps anything thrown while talking to GitHub to a GithubError. An Octokit RequestError has a
 * status; a request that never completed (DNS, refused, timeout, TLS) has none.
 */
export function toGithubError(error: unknown, now: Date): GithubError {
  if (error instanceof GithubError) return error;
  const failure = (error ?? {}) as Failure;
  if (typeof failure.status === "number") {
    // Octokit reports a request that never completed (DNS, refused, TLS) as status 500 with the
    // original error as `cause` and no `response`; a real GitHub 5xx always carries a response.
    if (failure.response === undefined) return new GithubError("network");
    return classifyResponse(
      failure.status,
      failure.response?.headers ?? failure.headers,
      now,
    );
  }
  if (failure.errors?.some((e) => e.type === "RATE_LIMITED")) {
    return new GithubError("rate_limited", retryTime(failure.headers, now));
  }
  if (failure.errors?.length) return new GithubError("unknown");
  // No status and no GraphQL errors: the request did not complete (DNS, refused, timeout, TLS).
  return new GithubError("network");
}
