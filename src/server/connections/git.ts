import { hasCredentialHelper } from "@/lib/connections/tools";
import type { GitStatus } from "@/lib/connections/tool-status";
import { ownerSchema, repoNameSchema } from "@/lib/settings/schema";
import { runCommand, type ToolRunner } from "@/server/exec";

// The Git row (research R6): nothing is written, nothing prompts, and the app never passes a token.
// `childEnv` already strips the token variables and sets GIT_TERMINAL_PROMPT=0.

const QUICK_MS = 10_000;

export type RepoRef = { owner: string; name: string };

/**
 * `git` present, a sign-in for it to use, and, when the inbox has a repository, a real read of it.
 * Push access cannot be proven without pushing, so the text says it is verified when first used.
 */
export async function checkGit(
  repo: RepoRef | null,
  runner?: ToolRunner,
): Promise<GitStatus> {
  const version = await runCommand(
    "git",
    ["--version"],
    { timeoutMs: QUICK_MS },
    runner,
  );
  if (!version.ok) return "git_not_found";

  const helper = await runCommand(
    "git",
    ["config", "--get-all", "credential.helper"],
    { timeoutMs: QUICK_MS },
    runner,
  );
  const gh = await runCommand(
    "gh",
    ["auth", "status"],
    { timeoutMs: QUICK_MS },
    runner,
  );
  if (!gh.ok && !(helper.ok && hasCredentialHelper(helper.stdout))) {
    return "gh_not_signed_in";
  }

  if (!repo) return "ready_unverified";

  // Only validated owner and name reach the URL; the array is never joined into a shell line.
  const owner = ownerSchema.safeParse(repo.owner);
  const name = repoNameSchema.safeParse(repo.name);
  if (!owner.success || !name.success) return "ready_unverified";
  const read = await runCommand(
    "git",
    [
      "ls-remote",
      "--exit-code",
      `https://github.com/${owner.data}/${name.data}.git`,
      "HEAD",
    ],
    { timeoutMs: QUICK_MS },
    runner,
  );
  return read.ok ? "ready" : "read_failed";
}
