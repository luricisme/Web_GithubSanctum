import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { err, fail, ok, type Result } from "@/lib/ai/failures";
import { WorktreeBusyError } from "@/server/busy";
import { lockPathFor, readLock } from "@/server/ai/lock-file";
import { canonicalPath } from "@/server/ai/worktree";

// One run per PR (spec FR-015). Two layers: a map for runs in this process, and a lock file beside
// the worktree for runs in another process (the proof script and the dev server). A lock whose
// process is gone is stale and is taken over.

const held = new Set<string>();

export type Release = () => Promise<void>;

export async function acquireRunLock(
  worktreePath: string,
  kind: string,
): Promise<Result<Release>> {
  const key = (await canonicalPath(worktreePath)).toLowerCase();
  if (held.has(key))
    return err(
      fail("run_in_progress", "a run is already active in this process"),
    );
  held.add(key);

  const path = lockPathFor(worktreePath);
  const body = JSON.stringify({
    pid: process.pid,
    startedAt: new Date().toISOString(),
    kind,
  });
  await mkdir(dirname(path), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await writeFile(path, body, { flag: "wx" });
      const release: Release = async () => {
        held.delete(key);
        await unlink(path).catch(() => undefined);
      };
      return ok(release);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        held.delete(key);
        return err(fail("internal", String(error)));
      }
      const lock = await readLock(worktreePath);
      if (lock.live) {
        held.delete(key);
        return err(
          fail("run_in_progress", `held by process ${lock.info?.pid}`),
        );
      }
      await unlink(path).catch(() => undefined); // stale: take it over
    }
  }
  held.delete(key);
  return err(fail("internal", "could not take the run lock"));
}

/** Every operation that writes to a worktree runs inside this (REVIEW.md finding 4). It fails fast. */
export async function withWorktreeLock<T>(
  worktreePath: string,
  kind: string,
  run: () => Promise<T>,
): Promise<T> {
  const lock = await acquireRunLock(worktreePath, kind);
  if (!lock.ok) throw new WorktreeBusyError(lock.failure.message);
  try {
    return await run();
  } finally {
    await lock.value();
  }
}
