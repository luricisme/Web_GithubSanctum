import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  assertDraftRepository,
  type DraftRepo,
  type Guard,
} from "@/lib/ai/draft-repo";
import {
  normaliseRemoteUrl,
  originUrlFromGitConfig,
} from "@/lib/ai/remote-url";
import { cloneOfWorktree, isManagedPath } from "@/server/ai/worktree";

// The server half of the draft-repository guard (constitution XV, spec FR-033): a clone path or a
// worktree path is judged by the origin of the clone, not by its name.

const DOC = "docs/test-repository.md";

export async function readTestRepositoryDoc(
  root = process.cwd(),
): Promise<string | null> {
  try {
    return await readFile(join(root, DOC), "utf8");
  } catch {
    return null;
  }
}

async function originOf(clonePath: string): Promise<string | null> {
  try {
    const config = await readFile(join(clonePath, ".git", "config"), "utf8");
    return originUrlFromGitConfig(config);
  } catch {
    return null;
  }
}

/** A clone folder is acceptable only when its origin is the draft test repository. */
export async function assertDraftClonePath(
  clonePath: string,
  markdown: string | null,
): Promise<Guard<DraftRepo>> {
  const origin = await originOf(clonePath);
  if (origin === null || normaliseRemoteUrl(origin) === null)
    return {
      ok: false,
      message: `Refused: ${clonePath} has no origin that can be checked against ${DOC} (constitution XV).`,
    };
  return assertDraftRepository(origin, markdown);
}

/**
 * A worktree is acceptable only when it sits directly under `<repos folder>/.sanctum-worktrees` and
 * the clone that owns it has the draft test repository as its origin.
 */
export async function assertDraftWorktree(
  worktreePath: string,
  reposFolder: string,
  markdown: string | null,
): Promise<Guard<DraftRepo>> {
  if (!(await isManagedPath(reposFolder, worktreePath)))
    return {
      ok: false,
      message: `Refused: ${worktreePath} is not a worktree this app made in the repos folder (constitution XV).`,
    };
  const clonePath = await cloneOfWorktree(worktreePath);
  if (clonePath === null)
    return {
      ok: false,
      message: `Refused: ${worktreePath} has no clone to check (constitution XV).`,
    };
  return assertDraftClonePath(clonePath, markdown);
}
