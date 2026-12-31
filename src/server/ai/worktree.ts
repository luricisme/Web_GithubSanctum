import { createHash } from "node:crypto";
import { realpath as realpathCallback } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  unlink,
} from "node:fs/promises";
import { promisify } from "node:util";
import { basename, dirname, join, resolve, sep } from "node:path";
import { safeRelativePath } from "@/lib/ai/anchor-paths";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import { isCredentialFailure, isMissingRemoteRef } from "@/lib/ai/git-errors";
import { CLONE_FETCH_MS, QUICK_MS } from "@/lib/ai/limits";
import {
  prTargetSchema,
  type Leftover,
  type PrTarget,
  type Worktree,
} from "@/lib/ai/types";
import { git } from "@/server/ai/git";
import { lockPathFor, readLock } from "@/server/ai/lock-file";
import { sleep } from "@/server/ai/sleep";
import {
  checkReposFolder,
  ensureClone,
  findClone,
} from "@/server/ai/repo-lookup";
import { findAllClones } from "@/server/repos-folder";

// One detached worktree per PR, made from the clone in the repos folder, outside every user
// checkout (spec FR-003 to FR-005; research R2, R10). The user's own checkout, its branches, index
// and files are never touched: the PR head is fetched into refs/sanctum/pr/<n>, a namespace no
// branch lives in, and the only other change in the clone is git's own worktree registration.

const realpathNative = promisify(realpathCallback.native);

export const WORKTREES_DIR = ".sanctum-worktrees";
/**
 * Git for Windows stops with "'$GIT_DIR' too big" when the worktree path plus "/.git" and about 50
 * more characters passes 260 (probe on Windows 11, git 2.54; specs/005 evidence). The path is
 * refused up front with a message that says what to shorten.
 */
export const MAX_WORKTREE_PATH_WINDOWS = 205;
const NAME_RULE = /^[A-Za-z0-9._-]+-\d+-[0-9a-f]{6}$/;
const REMOVE_RETRY_MS = 5_000;

export const worktreesRoot = (reposFolder: string) =>
  join(reposFolder, WORKTREES_DIR);

export function worktreeFolderName(target: PrTarget): string {
  const hash = createHash("sha256")
    .update(`${target.owner}/${target.repo}`.toLowerCase())
    .digest("hex")
    .slice(0, 6);
  return `${target.repo}-${target.number}-${hash}`;
}

function forward(path: string): string {
  return path.replace(/\\/g, "/");
}

/**
 * The real, long-form path: short 8.3 names (`LUONGT~1`) and links resolved by the operating system,
 * for a folder that does not exist yet its nearest existing parent. git prints this form, so every
 * comparison with git's output goes through it.
 */
export async function canonicalPath(path: string): Promise<string> {
  const absolute = resolve(path);
  try {
    return await realpathNative(absolute);
  } catch {
    const parent = dirname(absolute);
    if (parent === absolute) return absolute;
    return join(await canonicalPath(parent), basename(absolute));
  }
}

/** Paths compare without case on Windows. */
function pathKey(path: string): string {
  const text = forward(path).replace(/\/+$/, "");
  return process.platform === "win32" ? text.toLowerCase() : text;
}

export async function samePath(a: string, b: string): Promise<boolean> {
  return pathKey(await canonicalPath(a)) === pathKey(await canonicalPath(b));
}

type Registered = { path: string; head: string; detached: boolean };

async function registeredWorktrees(
  clonePath: string,
): Promise<Result<Registered[]>> {
  const result = await git(["worktree", "list", "--porcelain"], {
    cwd: clonePath,
    timeoutMs: QUICK_MS,
  });
  if (!result.ok) return err(fail("internal", result.stderr));
  const entries: Registered[] = [];
  let current: Registered | null = null;
  for (const line of result.stdout.split(/\r?\n/)) {
    if (line.startsWith("worktree ")) {
      current = {
        path: line.slice("worktree ".length),
        head: "",
        detached: false,
      };
      entries.push(current);
    } else if (current && line.startsWith("HEAD "))
      current.head = line.slice(5);
    else if (current && line === "detached") current.detached = true;
  }
  for (const entry of entries) entry.path = await canonicalPath(entry.path);
  return ok(entries);
}

async function isListed(entries: Registered[], path: string): Promise<boolean> {
  const key = pathKey(await canonicalPath(path));
  return entries.some((entry) => pathKey(entry.path) === key);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

export async function isWorktreeDirty(
  worktree: Pick<Worktree, "path">,
): Promise<Result<{ dirty: boolean; files: string[] }>> {
  const result = await git(
    ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    { cwd: worktree.path, timeoutMs: QUICK_MS, raw: true },
  );
  if (!result.ok) return err(fail("internal", result.stderr));
  const parts = result.stdout.split("\0").filter((part) => part !== "");
  const files: string[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const entry = parts[i];
    const code = entry.slice(0, 2);
    files.push(entry.slice(3));
    // A rename or copy is followed by its original path as its own entry.
    if (
      code[0] === "R" ||
      code[0] === "C" ||
      code[1] === "R" ||
      code[1] === "C"
    )
      i += 1;
  }
  return ok({ dirty: files.length > 0, files });
}

const busyRepos = new Map<string, Promise<unknown>>();

/** Runs `run` after whatever else works on the same repository in this process. */
function perRepo<T>(key: string, run: () => Promise<T>): Promise<T> {
  const next = (busyRepos.get(key) ?? Promise.resolve()).then(run);
  const settled = next.catch(() => undefined);
  busyRepos.set(key, settled);
  void settled.then(() => {
    if (busyRepos.get(key) === settled) busyRepos.delete(key);
  });
  return next;
}

export async function ensureWorktree(
  reposFolder: string | null | undefined,
  target: PrTarget,
  onProgress?: (line: string) => void,
): Promise<Result<Worktree>> {
  const key = `${reposFolder}|${target.owner}/${target.repo}`.toLowerCase();
  return perRepo(key, () => prepareWorktree(reposFolder, target, onProgress));
}

/**
 * Prepare the PR's worktree: find or clone the repository, fetch the PR head, then create, reuse or
 * move the detached worktree at exactly `target.headOid`. A worktree with uncommitted changes is
 * never moved (`worktree_dirty`).
 */
async function prepareWorktree(
  reposFolder: string | null | undefined,
  target: PrTarget,
  onProgress?: (line: string) => void,
): Promise<Result<Worktree>> {
  const parsed = prTargetSchema.safeParse(target);
  if (!parsed.success)
    return err(
      fail(
        "internal",
        `invalid pull request target: ${parsed.error.issues[0]?.path.join(".")}`,
      ),
    );

  const folderCheck = await checkReposFolder(reposFolder, { write: true });
  if (!folderCheck.ok) return folderCheck;
  const folder = folderCheck.value;
  const root = worktreesRoot(folder);
  const path = join(root, worktreeFolderName(target));
  if (process.platform === "win32" && path.length > MAX_WORKTREE_PATH_WINDOWS)
    return err(
      fail(
        "repos_folder_unusable",
        `the worktree path would be ${path.length} characters; git for Windows allows at most ${MAX_WORKTREE_PATH_WINDOWS}. Use a shorter repos folder path.`,
      ),
    );
  const build = (
    outcome: Worktree["outcome"],
    clonePath: string,
  ): Worktree => ({
    path,
    clonePath,
    target,
    headOid: target.headOid,
    outcome,
  });

  // A worktree that is already at the head is reused without touching the network.
  const existing = await findClone(folder, target);
  if (!existing.ok) return existing;
  if (existing.value && (await exists(path))) {
    const registeredNow = await registeredWorktrees(existing.value.path);
    if (registeredNow.ok && (await isListed(registeredNow.value, path))) {
      const head = await git(["rev-parse", "HEAD"], {
        cwd: path,
        timeoutMs: QUICK_MS,
      });
      if (head.ok && head.stdout === target.headOid)
        return ok(build("reused", existing.value.path));
    }
  }

  const clone = existing.value
    ? ok({ path: existing.value.path, cloned: false })
    : await ensureClone(folder, target, onProgress);
  if (!clone.ok) return clone;
  const clonePath = clone.value.path;

  // 1. the PR head, into a private ref namespace
  const refspec = `+refs/pull/${target.number}/head:refs/sanctum/pr/${target.number}`;
  const fetched = await git(
    ["fetch", "--no-tags", "--progress", "--", "origin", refspec],
    {
      cwd: clonePath,
      timeoutMs: CLONE_FETCH_MS,
      onLine: onProgress,
    },
  );
  if (fetched.missing) return err(fail("internal", fetched.stderr));
  if (!fetched.ok) {
    if (isCredentialFailure(fetched.stderr))
      return err(fail("git_credentials", fetched.stderr));
    if (isMissingRemoteRef(fetched.stderr))
      return err(fail("head_missing", fetched.stderr));
    return err(
      fail("fetch_failed", fetched.timedOut ? "timed out" : fetched.stderr),
    );
  }
  const present = await git(["cat-file", "-e", `${target.headOid}^{commit}`], {
    cwd: clonePath,
    timeoutMs: QUICK_MS,
  });
  if (!present.ok)
    return err(
      fail(
        "head_missing",
        `commit ${target.headOid} is not in the fetched pull ref`,
      ),
    );

  // The base commit too, for the diff a review is anchored to (the base branch may have moved on).
  const baseHere = await git(["cat-file", "-e", `${target.baseOid}^{commit}`], {
    cwd: clonePath,
    timeoutMs: QUICK_MS,
  });
  if (!baseHere.ok) {
    const baseFetch = await git(
      ["fetch", "--no-tags", "--", "origin", target.baseOid],
      {
        cwd: clonePath,
        timeoutMs: CLONE_FETCH_MS,
      },
    );
    if (!baseFetch.ok) {
      if (isCredentialFailure(baseFetch.stderr))
        return err(fail("git_credentials", baseFetch.stderr));
      return err(
        fail(
          "fetch_failed",
          `base commit ${target.baseOid}: ${baseFetch.stderr}`,
        ),
      );
    }
  }

  // 2. the worktree
  const registered = await registeredWorktrees(clonePath);
  if (!registered.ok) return registered;
  const isRegistered = await isListed(registered.value, path);

  if (await exists(path)) {
    if (!isRegistered)
      return err(
        fail(
          "worktree_not_managed",
          `${path} exists but is not registered with its clone; discard it`,
        ),
      );
    const head = await git(["rev-parse", "HEAD"], {
      cwd: path,
      timeoutMs: QUICK_MS,
    });
    if (!head.ok) return err(fail("internal", head.stderr));
    if (head.stdout === target.headOid) return ok(build("reused", clonePath));
    const dirty = await isWorktreeDirty({ path });
    if (!dirty.ok) return dirty;
    if (dirty.value.dirty)
      return err(
        fail("worktree_dirty", dirty.value.files.slice(0, 20).join(", ")),
      );
    const moved = await git(
      ["checkout", "--detach", "-q", target.headOid, "--"],
      {
        cwd: path,
        timeoutMs: QUICK_MS,
      },
    );
    if (!moved.ok) return err(fail("internal", moved.stderr));
    return ok(build("moved", clonePath));
  }

  if (isRegistered)
    await git(["worktree", "prune"], { cwd: clonePath, timeoutMs: QUICK_MS });
  await mkdir(root, { recursive: true });
  const added = await git(
    ["worktree", "add", "--detach", "--", path, target.headOid],
    {
      cwd: clonePath,
      timeoutMs: CLONE_FETCH_MS,
      onLine: onProgress,
    },
  );
  if (!added.ok) {
    const leftover = await exists(path);
    return err(
      fail("internal", added.stderr, leftover ? "left_behind" : "nothing"),
    );
  }
  return ok(build("created", clonePath));
}

/** The clone that owns a worktree, from its `.git` file, or null. */
export async function cloneOfWorktree(path: string): Promise<string | null> {
  try {
    const text = await readFile(join(path, ".git"), "utf8");
    const match = /^gitdir:\s*(.+)$/m.exec(text);
    if (!match) return null;
    const gitdir = forward(match[1].trim());
    const parts = gitdir.split("/");
    const at = parts.lastIndexOf("worktrees");
    if (at < 2 || parts[at - 1] !== ".git") return null;
    return parts.slice(0, at - 1).join("/") || null;
  } catch {
    return null;
  }
}

/** True when `path` is a folder this app made: directly under the worktree folder, by its name rule. */
export async function isManagedPath(
  reposFolder: string,
  path: string,
): Promise<boolean> {
  const resolved = resolve(path);
  return (
    NAME_RULE.test(basename(resolved)) &&
    (await samePath(dirname(resolved), worktreesRoot(reposFolder)))
  );
}

/** Where a worktree's own clone is, after the checks `startRun` and `discard` both make. */
export async function managedWorktreeClone(
  reposFolder: string,
  path: string,
): Promise<Result<string>> {
  if (!(await isManagedPath(reposFolder, path)))
    return err(fail("worktree_not_managed", path));
  const clonePath = await cloneOfWorktree(path);
  if (clonePath === null)
    return err(fail("worktree_not_managed", `${path} has no registration`));
  const registered = await registeredWorktrees(clonePath);
  if (!registered.ok)
    return err(
      fail(
        "worktree_not_managed",
        `${path}: ${registered.failure.detail ?? ""}`,
      ),
    );
  if (!(await isListed(registered.value, path)))
    return err(
      fail("worktree_not_managed", `${path} is not registered with its clone`),
    );
  return ok(clonePath);
}

async function isLeftoverFolder(
  reposFolder: string,
  path: string,
): Promise<boolean> {
  if (!(await isManagedPath(reposFolder, path))) return false;
  try {
    if (!(await stat(path)).isDirectory()) return false;
    const entries = await readdir(path);
    return entries.length === 0 || entries.includes(".git");
  } catch {
    return false;
  }
}

async function removeLeftover(
  path: string,
): Promise<Result<{ removed: true }>> {
  const deadline = Date.now() + REMOVE_RETRY_MS;
  for (;;) {
    await rm(path, { recursive: true, force: true }).catch(() => undefined);
    if (!(await exists(path))) break;
    if (Date.now() >= deadline)
      return err(fail("worktree_locked", path, "left_behind"));
    await sleep(500);
  }
  await unlink(lockPathFor(path)).catch(() => undefined);
  return ok({ removed: true });
}

export async function discardWorktree(
  reposFolder: string | null | undefined,
  path: string,
): Promise<Result<{ removed: true }>> {
  const folder = await checkReposFolder(reposFolder, { write: false });
  if (!folder.ok) return folder;
  const managed = await managedWorktreeClone(folder.value, path);
  if (!managed.ok) {
    // A folder this app made whose registration is gone (a removal that failed half way) is a
    // leftover: it can be removed, but only if it is empty or still carries git's `.git` pointer.
    if (await isLeftoverFolder(folder.value, path)) return removeLeftover(path);
    return managed;
  }
  const lock = await readLock(path);
  if (lock.live) return err(fail("run_in_progress", `pid ${lock.info?.pid}`));

  const deadline = Date.now() + REMOVE_RETRY_MS;
  for (;;) {
    const removed = await git(["worktree", "remove", "--force", "--", path], {
      cwd: managed.value,
      timeoutMs: QUICK_MS,
    });
    if (removed.ok && !(await exists(path))) break;
    // Windows can hold a file for a moment (an indexer, an editor): retry before giving up.
    if (Date.now() >= deadline) {
      if (!(await exists(path))) {
        await git(["worktree", "prune"], {
          cwd: managed.value,
          timeoutMs: QUICK_MS,
        });
        break;
      }
      // git may have emptied the folder but kept it; a plain remove is a last try.
      await rm(path, { recursive: true, force: true }).catch(() => undefined);
      if (!(await exists(path))) {
        await git(["worktree", "prune"], {
          cwd: managed.value,
          timeoutMs: QUICK_MS,
        });
        break;
      }
      return err(fail("worktree_locked", removed.stderr, "left_behind"));
    }
    await sleep(500);
  }
  await unlink(lockPathFor(path)).catch(() => undefined);
  return ok({ removed: true });
}

/** Read-only: worktree folders and registrations that do not match, and stale locks. */
export async function listLeftovers(
  reposFolder: string | null | undefined,
): Promise<Leftover[]> {
  const folder = reposFolder?.trim();
  if (!folder) return [];
  const root = worktreesRoot(folder);
  const rootKey = pathKey(await canonicalPath(root));
  const leftovers: Leftover[] = [];
  let entries: string[] = [];
  try {
    entries = await readdir(root);
  } catch {
    // no worktree folder yet
  }

  const folders = new Set<string>();
  for (const entry of entries) {
    const full = join(root, entry);
    if (entry.endsWith(".lock")) {
      const target = full.slice(0, -".lock".length);
      const lock = await readLock(target);
      if (!lock.live) leftovers.push({ kind: "stale_lock", path: full });
      continue;
    }
    let isDir = false;
    try {
      isDir = (await stat(full)).isDirectory();
    } catch {
      continue;
    }
    if (!isDir) continue;
    folders.add(pathKey(full));
    const clonePath = await cloneOfWorktree(full);
    const registered = clonePath ? await registeredWorktrees(clonePath) : null;
    const ok = registered?.ok && (await isListed(registered.value, full));
    if (!ok)
      leftovers.push({
        kind: "folder_without_registration",
        path: full,
        clonePath: clonePath ?? undefined,
      });
  }

  // Per-run prompt folders are removed at the end of a run; one that is old was left by a crash.
  try {
    const promptRoot = join(folder, ".sanctum-prompts");
    for (const entry of await readdir(promptRoot)) {
      const full = join(promptRoot, entry);
      const info = await stat(full).catch(() => null);
      if (info && Date.now() - info.mtimeMs > 60 * 60 * 1000)
        leftovers.push({ kind: "stale_prompt_folder", path: full });
    }
  } catch {
    // no prompt folder
  }

  const clones = new Set<string>();
  for (const list of (await findAllClones(folder)).values())
    for (const c of list) clones.add(c);
  for (const clonePath of clones) {
    const registered = await registeredWorktrees(clonePath);
    if (!registered.ok) continue;
    for (const entry of registered.value) {
      if (pathKey(dirname(entry.path)) !== rootKey) continue;
      if (!(await exists(entry.path)))
        leftovers.push({
          kind: "registration_without_folder",
          path: entry.path,
          clonePath,
        });
    }
  }
  return leftovers;
}

/** A path inside the worktree, with symbolic links resolved, or a failure. */
export async function resolveInsideWorktree(
  worktree: Pick<Worktree, "path">,
  relativePath: string,
): Promise<Result<string>> {
  const safe = safeRelativePath(relativePath);
  if (safe === null)
    return err(fail("invalid_output", "path is not a safe relative path"));
  try {
    const root = await realpath(worktree.path);
    const target = await realpath(join(worktree.path, safe));
    if (target !== root && !target.startsWith(root + sep))
      return err(fail("invalid_output", "path leaves the worktree"));
    return ok(target);
  } catch {
    return err(fail("invalid_output", "path does not exist in the worktree"));
  }
}
