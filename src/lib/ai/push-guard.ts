import { err, fail, ok, type AiFailure, type Result } from "@/lib/ai/failures";
import { redactText } from "@/lib/ai/redact";
import type { PrTarget } from "@/lib/ai/types";

// Pure rules for the one push the integration may make: `HEAD:refs/heads/<PR head branch>` of the
// PR's own repository, never forced (specs/005-copilot-cli-spike/contracts/ai-module.md rule 4).

// The rules of `git check-ref-format --branch`, plus the ones a branch used as data must keep:
// no leading dash (an option), no NUL or control characters. A test compares this with real git.
const FORBIDDEN_CHARS = /[\u0000-\u0020\u007f~^:?*[\\]/;

function branchProblem(branch: string): string | null {
  if (branch === "") return "the branch name is empty";
  if (branch.startsWith("-")) return "the branch name starts with a dash";
  if (branch === "@" || branch === "HEAD") return `"${branch}" is not a branch`;
  if (branch.startsWith("refs/")) return "give the branch name, not a ref";
  if (FORBIDDEN_CHARS.test(branch))
    return "the branch name has a character git does not allow";
  if (branch.includes("..") || branch.includes("@{") || branch.includes("//"))
    return "the branch name has a sequence git does not allow";
  if (branch.startsWith("/") || branch.endsWith("/") || branch.endsWith("."))
    return "the branch name starts or ends with a character git does not allow";
  for (const part of branch.split("/"))
    if (part.startsWith(".") || part.endsWith(".lock"))
      return "a part of the branch name is one git does not allow";
  return null;
}

/** Everything that can be decided from the PR data alone, before any git process starts. */
export function checkPushTarget(
  target: Pick<
    PrTarget,
    "headRepo" | "baseRepo" | "headRefName" | "baseRefName"
  >,
): Result<{ branch: string }> {
  if (target.headRepo.toLowerCase() !== target.baseRepo.toLowerCase())
    return err(
      fail("fork_unsupported", `${target.headRepo} is not ${target.baseRepo}`),
    );
  const problem = branchProblem(target.headRefName);
  if (problem !== null) return err(fail("push_refused", problem));
  if (target.headRefName === target.baseRefName)
    return err(fail("push_refused", "the head branch is the base branch"));
  return ok({ branch: target.headRefName });
}

const MOVED =
  /\[rejected\][^\n]*\((fetch first|non-fast-forward)\)|fetch first|non-fast-forward/i;
const CREDENTIALS = [
  /authentication failed/i,
  /could not read (username|password)/i,
  /terminal prompts disabled/i,
  /permission denied/i,
  /invalid username or (password|token)/i,
  /requested url returned error: 40[13]/i,
  /write access to repository not granted/i,
];
const REJECTED = [
  /protected branch/i,
  /hook declined/i,
  /\[remote rejected\]/i,
  /unable to access|could not resolve host|failed to connect|connection (refused|timed out)/i,
];

/** Names what git said after a push. `null` means it succeeded. Credentials win over the rest. */
export function classifyPushOutput(
  exitCode: number | null,
  stderr: string,
): AiFailure | null {
  if (exitCode === 0) return null;
  const excerpt = redactText(stderr.trim(), 600);
  if (CREDENTIALS.some((pattern) => pattern.test(stderr)))
    return fail("push_credentials", excerpt);
  if (MOVED.test(stderr)) return fail("push_branch_moved", excerpt);
  if (REJECTED.some((pattern) => pattern.test(stderr)))
    return fail("push_rejected", excerpt);
  return fail("internal", excerpt);
}
