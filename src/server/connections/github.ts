import { getConfiguredClient, getViewer, GithubError } from "@/server/github";
import { formatLocalDate } from "@/lib/inbox/format";
import {
  deriveGithubStatus,
  type GithubCheck,
  type GithubStatus,
} from "@/lib/connections/github-status";
import { readLatestRuns } from "@/server/db/inbox-store";
import { logSafe } from "@/server/log";

const CHECK_TIMEOUT_MS = 10_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new GithubError("network")),
      CHECK_TIMEOUT_MS,
    );
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * The GitHub row: one read-only `GET /user` and the last run's organisation notes. Returns a closed
 * status; the token is read inside the client and never leaves it. With a `candidate` it is that token
 * that is checked, not the saved one.
 */
export async function checkGithub(candidate?: string): Promise<GithubStatus> {
  const client = getConfiguredClient(candidate);
  if (!client)
    return deriveGithubStatus({ hasToken: false, ssoOrganizations: [] });

  let check: GithubCheck;
  try {
    const viewer = await withTimeout(getViewer(client));
    check = { ok: true, viewer };
  } catch (error) {
    if (error instanceof GithubError) {
      check = {
        ok: false,
        code: error.code,
        retryAtLabel: error.retryAt ? formatLocalDate(error.retryAt) : null,
      };
    } else {
      logSafe("the GitHub check failed", error);
      check = { ok: false, code: "unknown" };
    }
  }

  // The last run's notes are about the saved token, not about a candidate.
  if (candidate)
    return deriveGithubStatus({ hasToken: true, check, ssoOrganizations: [] });

  let sso: string[] = [];
  try {
    const [latest] = await readLatestRuns(1);
    sso = latest?.failures?.ssoOrganizations ?? [];
  } catch {
    // the connection check does not need the database
  }
  return deriveGithubStatus({ hasToken: true, check, ssoOrganizations: sso });
}
