import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { isCredentialFailure } from "@/lib/ai/git-errors";
import { err, fail, ok, type AiFailure, type Result } from "@/lib/ai/failures";
import { CLONE_FETCH_MS } from "@/lib/ai/limits";
import { normaliseRemoteUrl } from "@/lib/ai/remote-url";
import type { PrTarget } from "@/lib/ai/types";
import { findAllClones, probeFolder } from "@/server/connections/repos-folder";
import { git } from "@/server/ai/git";

// Finding a PR's repository in the repos folder by its remote, and cloning it there when missing
// (spec FR-001, FR-002, FR-006). Nothing is ever cloned anywhere else.

/** unset / missing / not a folder (and, for writes, not writable) become a failure. */
export async function checkReposFolder(
  reposFolder: string | null | undefined,
  options: { write: boolean },
): Promise<Result<string>> {
  const folder = reposFolder?.trim();
  if (!folder) return err(fail("repos_folder_unset"));
  if (options.write) {
    const probe = await probeFolder(folder);
    if (!probe.exists || !probe.isDirectory || !probe.writable)
      return err(fail("repos_folder_unusable", folder));
    return ok(folder);
  }
  try {
    if (!(await stat(folder)).isDirectory())
      return err(fail("repos_folder_unusable", folder));
  } catch {
    return err(fail("repos_folder_unusable", folder));
  }
  return ok(folder);
}

/** The clone of the PR's repository: `{ path }`, or `null` when there is none. */
export async function findClone(
  reposFolder: string | null | undefined,
  target: PrTarget,
): Promise<Result<{ path: string } | null>> {
  const folder = await checkReposFolder(reposFolder, { write: false });
  if (!folder.ok) return folder;
  const key = normaliseRemoteUrl(target.cloneUrl);
  if (key === null)
    return err(
      fail("internal", "the clone URL is not a remote that can be compared"),
    );
  const matches = (await findAllClones(folder.value)).get(key) ?? [];
  if (matches.length === 0) return ok(null);
  if (matches.length > 1)
    return err(fail("repo_ambiguous", matches.join("; ")));
  return ok({ path: matches[0] });
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function freeCloneFolder(
  folder: string,
  repo: string,
): Promise<string | null> {
  for (let n = 1; n <= 9; n += 1) {
    const candidate = join(folder, n === 1 ? repo : `${repo}-${n}`);
    if (!(await exists(candidate))) return candidate;
  }
  return null;
}

export type CloneResult = { path: string; cloned: boolean };

export async function ensureClone(
  reposFolder: string | null | undefined,
  target: PrTarget,
  onProgress?: (line: string) => void,
): Promise<Result<CloneResult>> {
  const folder = await checkReposFolder(reposFolder, { write: true });
  if (!folder.ok) return folder;
  const found = await findClone(folder.value, target);
  if (!found.ok) return found;
  if (found.value) return ok({ path: found.value.path, cloned: false });

  const directory = await freeCloneFolder(folder.value, target.repo);
  if (directory === null)
    return err(fail("clone_failed", "no free folder name in the repos folder"));

  const result = await git(
    ["clone", "--progress", "--", target.cloneUrl, directory],
    {
      cwd: folder.value,
      timeoutMs: CLONE_FETCH_MS,
      onLine: onProgress,
    },
  );
  if (result.missing) return err(fail("internal", result.stderr));
  if (!result.ok) {
    let failure: AiFailure = isCredentialFailure(result.stderr)
      ? fail("git_credentials", result.stderr)
      : fail("clone_failed", result.timedOut ? "timed out" : result.stderr);
    if (await exists(directory)) {
      await rm(directory, {
        recursive: true,
        force: true,
        maxRetries: 5,
      }).catch(() => undefined);
      if (await exists(directory))
        failure = {
          ...failure,
          changed: "left_behind",
          detail:
            `${failure.detail ?? ""} (partial folder left at ${directory})`.trim(),
        };
    }
    return err(failure);
  }
  return ok({ path: directory, cloned: true });
}
