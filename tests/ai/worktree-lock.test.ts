import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { withWorktreeLock } from "@/server/ai/run-lock";
import { WorktreeBusyError } from "@/server/busy";

// REVIEW.md finding 4: one writer of a worktree at a time, and the lock is freed after a failure.

it("refuses a second writer and frees the lock when the first one throws", async () => {
  const root = mkdtempSync(join(tmpdir(), "lock-"));
  const path = join(root, "wt");
  try {
    let release!: () => void;
    const first = withWorktreeLock(path, "apply", async () => {
      await new Promise<void>((r) => (release = r));
      throw new Error("boom");
    });
    await new Promise((r) => setTimeout(r, 100));
    await expect(withWorktreeLock(path, "edit", async () => 1)).rejects.toThrow(
      WorktreeBusyError,
    );
    release();
    await expect(first).rejects.toThrow("boom");
    await expect(withWorktreeLock(path, "edit", async () => 1)).resolves.toBe(
      1,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
