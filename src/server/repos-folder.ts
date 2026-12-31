import { randomBytes } from "node:crypto";
import {
  lstat,
  readdir,
  readFile,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { originFromGitConfig } from "@/lib/connections/tools";
import {
  normaliseRemoteUrl,
  originUrlFromGitConfig,
} from "@/lib/ai/remote-url";

// The repos-folder check (research R13). Nothing is cloned or changed: the only write is a probe
// file that is deleted at once. The folder path is validated by the caller and never reaches a shell.

const MAX_DIRECTORIES = 500;
const MAX_CONFIG_BYTES = 128 * 1024;

export type FolderProbe = {
  exists: boolean;
  isDirectory: boolean;
  writable: boolean;
};

/** Exists, is a directory, and can be written to (a probe file is created and removed). */
export async function probeFolder(folder: string): Promise<FolderProbe> {
  let isDirectory = false;
  try {
    isDirectory = (await stat(folder)).isDirectory();
  } catch {
    return { exists: false, isDirectory: false, writable: false };
  }
  if (!isDirectory)
    return { exists: true, isDirectory: false, writable: false };

  // fs.access(W_OK) ignores Windows access lists, so write a real file.
  const probe = join(
    folder,
    `.sanctum-probe-${randomBytes(6).toString("hex")}`,
  );
  let writable = false;
  try {
    await writeFile(probe, "", { flag: "wx" });
    writable = true;
  } catch {
    writable = false;
  } finally {
    try {
      await unlink(probe);
    } catch {
      // not created, or already gone
    }
  }
  return { exists: true, isDirectory: true, writable };
}

/** The text of a clone's `.git/config`, or null when the folder is not a plain clone. */
async function configOfClone(directory: string): Promise<string | null> {
  const git = join(directory, ".git");
  let info;
  try {
    info = await lstat(git);
  } catch {
    return null;
  }
  // A .git file (worktree or submodule) is skipped, and so is a link.
  if (!info.isDirectory()) return null;
  try {
    const config = join(git, "config");
    if ((await stat(config)).size > MAX_CONFIG_BYTES) return null;
    return await readFile(config, "utf8");
  } catch {
    return null;
  }
}

/**
 * The shared walk: the children and grandchildren of `folder`, at most 500 directories, symbolic
 * links not followed, folders named `.sanctum-*` (the worktree folder) never entered. `keyOf` turns
 * a clone's git config into the key to group by; every folder is kept per key, in scan order.
 */
async function walkClones(
  folder: string,
  keyOf: (config: string) => string | null,
): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  let visited = 0;

  async function children(directory: string): Promise<string[]> {
    try {
      const entries = await readdir(directory, { withFileTypes: true });
      return entries
        .filter(
          (entry) =>
            entry.isDirectory() &&
            !entry.isSymbolicLink() &&
            !entry.name.startsWith(".sanctum-"),
        )
        .map((entry) => join(directory, entry.name));
    } catch {
      return [];
    }
  }

  async function visit(directory: string, depth: number): Promise<void> {
    if (visited >= MAX_DIRECTORIES) return;
    visited += 1;
    const config = await configOfClone(directory);
    const key = config === null ? null : keyOf(config);
    if (key) {
      const list = found.get(key) ?? [];
      list.push(directory);
      found.set(key, list);
      return;
    }
    if (depth >= 2) return;
    for (const child of await children(directory)) {
      if (visited >= MAX_DIRECTORIES) return;
      await visit(child, depth + 1);
    }
  }

  for (const child of await children(folder)) {
    if (visited >= MAX_DIRECTORIES) break;
    await visit(child, 1);
  }
  return found;
}

/**
 * Existing clones by `owner/name` (lower-case) mapped to their folder: the children and
 * grandchildren of `folder`, at most 500 directories, symbolic links not followed.
 */
export async function findClones(folder: string): Promise<Map<string, string>> {
  const all = await walkClones(folder, (config) => originFromGitConfig(config));
  return new Map([...all].map(([key, folders]) => [key, folders[0]]));
}

/**
 * Every clone per remote, for feature 005: keyed by `normaliseRemoteUrl` of the raw origin URL, so
 * a GitHub URL in any spelling and a local path both work, and two clones of one repository are
 * both reported (the integration refuses an ambiguous repository instead of picking one).
 */
export async function findAllClones(
  folder: string,
): Promise<Map<string, string[]>> {
  return walkClones(folder, (config) => {
    const raw = originUrlFromGitConfig(config);
    return raw ? normaliseRemoteUrl(raw) : null;
  });
}

export type FolderCheck = FolderProbe & {
  clones: { repository: string; path: string }[];
  wouldClone: string[];
};

/** The probe and, when the folder is usable, the inbox repositories split into found and missing. */
export async function checkFolder(
  folder: string,
  inboxRepositories: string[],
): Promise<FolderCheck> {
  const probe = await probeFolder(folder);
  if (!probe.exists || !probe.isDirectory) {
    return { ...probe, clones: [], wouldClone: [] };
  }
  const found = await findClones(folder);
  const clones: FolderCheck["clones"] = [];
  const wouldClone: string[] = [];
  for (const repository of inboxRepositories) {
    const path = found.get(repository.toLowerCase());
    if (path) clones.push({ repository, path });
    else wouldClone.push(repository);
  }
  return { ...probe, clones, wouldClone };
}
