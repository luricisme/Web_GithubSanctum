import { readFile } from "node:fs/promises";
import { isAlive } from "@/server/ai/process-tree";

// The per-PR run lock sits beside the worktree folder as `<worktree path>.lock`, so removing the
// folder never loses it and the proof script and the dev server can see each other's runs
// (specs/005-copilot-cli-spike/data-model.md, "Lock file"). run-lock.ts writes it; the worktree
// module only reads it, to refuse a discard during a run and to report a stale lock.

export type LockInfo = { pid: number; startedAt: string; kind: string };

export const lockPathFor = (worktreePath: string) => `${worktreePath}.lock`;

export async function readLock(worktreePath: string): Promise<{
  info: LockInfo | null;
  exists: boolean;
  live: boolean;
}> {
  let text: string;
  try {
    text = await readFile(lockPathFor(worktreePath), "utf8");
  } catch {
    return { info: null, exists: false, live: false };
  }
  try {
    const parsed = JSON.parse(text) as Partial<LockInfo>;
    if (typeof parsed.pid === "number" && Number.isInteger(parsed.pid)) {
      const info: LockInfo = {
        pid: parsed.pid,
        startedAt: String(parsed.startedAt ?? ""),
        kind: String(parsed.kind ?? ""),
      };
      return { info, exists: true, live: isAlive(info.pid) };
    }
  } catch {
    // an unreadable lock is stale
  }
  return { info: null, exists: true, live: false };
}
