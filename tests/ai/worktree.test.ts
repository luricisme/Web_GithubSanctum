import { createServer, type Server } from "node:http";
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInsideWorktree, safeRelativePath } from "@/lib/ai/anchor-paths";
import {
  discardWorktree,
  ensureWorktree,
  isWorktreeDirty,
  listLeftovers,
  resolveInsideWorktree,
  worktreesRoot,
} from "@/server/ai/worktree";
import {
  addBulk,
  advanceRemote,
  dirtyOwnCheckout,
  git,
  makeWorld,
  publishPullRef,
  snapshot,
  targetFor,
  type World,
} from "../support/git-fixtures";

let world: World;
beforeEach(() => {
  world = makeWorld();
  publishPullRef(world, 7, world.featSha);
});
afterEach(() => world.cleanup());

const ensure = (overrides = {}) =>
  ensureWorktree(world.reposFolder, targetFor(world, overrides));

async function mustEnsure(overrides = {}) {
  const result = await ensure(overrides);
  if (!result.ok)
    throw new Error(`${result.failure.reason}: ${result.failure.detail}`);
  return result.value;
}

describe("ensureWorktree", () => {
  it("creates a detached worktree at the head, outside the user's checkout", async () => {
    const worktree = await mustEnsure();
    expect(worktree.outcome).toBe("created");
    expect(worktree.path.startsWith(worktreesRoot(world.reposFolder))).toBe(
      true,
    );
    expect(git(worktree.path, "rev-parse", "HEAD")).toBe(world.featSha);
    expect(git(worktree.path, "rev-parse", "--abbrev-ref", "HEAD")).toBe(
      "HEAD",
    );
    expect(existsSync(join(worktree.path, "b.txt"))).toBe(true);
  });

  it("W3 reuses the worktree at the same head without touching the network", async () => {
    await mustEnsure();
    // Remove the PR ref from the remote: a second call that fetched would now fail.
    git(join(world.root, "origin.git"), "update-ref", "-d", "refs/pull/7/head");
    const again = await mustEnsure();
    expect(again.outcome).toBe("reused");
  });

  it("W4 moves a clean worktree to a new head", async () => {
    await mustEnsure();
    const next = advanceRemote(world, "feat/x");
    publishPullRef(world, 7, next);
    const moved = await mustEnsure({ headOid: next });
    expect(moved.outcome).toBe("moved");
    expect(git(moved.path, "rev-parse", "HEAD")).toBe(next);
  });

  for (const [name, change] of [
    [
      "a modified tracked file",
      (path: string) => writeFileSync(join(path, "a.txt"), "edited\n"),
    ],
    [
      "an untracked file",
      (path: string) => writeFileSync(join(path, "new.txt"), "new\n"),
    ],
    [
      "a staged file",
      (path: string) => {
        writeFileSync(join(path, "staged.txt"), "s\n");
        git(path, "add", "--", "staged.txt");
      },
    ],
  ] as const) {
    it(`W4a refuses to move a worktree with ${name}, and leaves it exactly as it was`, async () => {
      const worktree = await mustEnsure();
      change(worktree.path);
      const before = snapshot(worktree.path);
      const rootBefore = readdirSync(worktreesRoot(world.reposFolder)).sort();
      const next = advanceRemote(world, "feat/x");
      publishPullRef(world, 7, next);
      const result = await ensure({ headOid: next });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.failure.reason).toBe("worktree_dirty");
      expect(snapshot(worktree.path)).toEqual(before);
      expect(readdirSync(worktreesRoot(world.reposFolder)).sort()).toEqual(
        rootBefore,
      );
      expect(git(world.clone, "stash", "list")).toBe("");
    });
  }

  it("W5 leaves the user's own checkout untouched, even dirty on the PR branch", async () => {
    git(world.clone, "checkout", "-q", "feat/x");
    dirtyOwnCheckout(world.clone);
    const before = snapshot(world.clone);

    const created = await mustEnsure();
    expect(snapshot(world.clone)).toEqual(before);
    await mustEnsure();
    expect(snapshot(world.clone)).toEqual(before);
    const next = advanceRemote(world, "feat/x");
    publishPullRef(world, 7, next);
    await mustEnsure({ headOid: next });
    expect(snapshot(world.clone)).toEqual(before);
    const removed = await discardWorktree(world.reposFolder, created.path);
    expect(removed.ok).toBe(true);
    expect(snapshot(world.clone)).toEqual(before);
  });

  it("W10 fetches the PR head into refs/sanctum only, leaving branches and remotes alone", async () => {
    const before = git(
      world.clone,
      "for-each-ref",
      "refs/heads",
      "refs/remotes",
    );
    await mustEnsure();
    expect(git(world.clone, "for-each-ref", "refs/heads", "refs/remotes")).toBe(
      before,
    );
    expect(git(world.clone, "rev-parse", "refs/sanctum/pr/7")).toBe(
      world.featSha,
    );
  });

  it("W11 gives head_missing when the commit is not in the fetched ref", async () => {
    const result = await ensure({ headOid: "deadbeef".repeat(5) });
    expect(result.ok === false && result.failure.reason).toBe("head_missing");
    expect(existsSync(worktreesRoot(world.reposFolder))).toBe(false);
  });

  it("gives head_missing when the PR ref is gone from the remote", async () => {
    git(join(world.root, "origin.git"), "update-ref", "-d", "refs/pull/7/head");
    const result = await ensure();
    expect(result.ok === false && result.failure.reason).toBe("head_missing");
  });

  it("refuses a target that is not valid", async () => {
    const result = await ensure({ headOid: "not-a-sha" });
    expect(result.ok === false && result.failure.reason).toBe("internal");
  });

  it("clones first when the repos folder has no clone", async () => {
    const empty = join(world.root, "empty-repos");
    mkdirSync(empty);
    const lines: string[] = [];
    const result = await ensureWorktree(empty, targetFor(world), (l) =>
      lines.push(l),
    );
    expect(result.ok).toBe(true);
    expect(existsSync(join(empty, "world", ".git"))).toBe(true);
    expect(lines.length).toBeGreaterThan(0);
  });

  describe("a remote that wants a login (FR-026, W2c)", () => {
    let server: Server;
    beforeEach(async () => {
      server = createServer((_req, res) => {
        res.statusCode = 401;
        res.setHeader("WWW-Authenticate", 'Basic realm="test"');
        res.end();
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
    });
    afterEach(
      () => new Promise<void>((resolve) => server.close(() => resolve())),
    );

    it("fetch gives git_credentials and does not wait for a person", async () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      const url = `http://127.0.0.1:${port}/octo/world.git`;
      git(world.clone, "remote", "set-url", "origin", url);
      const started = Date.now();
      const result = await ensure({ cloneUrl: url });
      expect(Date.now() - started).toBeLessThan(20_000);
      expect(result.ok === false && result.failure.reason).toBe(
        "git_credentials",
      );
    });
  });
});

describe("isWorktreeDirty", () => {
  it("is clean for a fresh worktree and lists changed files, with names kept whole", async () => {
    const worktree = await mustEnsure();
    expect(await isWorktreeDirty(worktree)).toEqual({
      ok: true,
      value: { dirty: false, files: [] },
    });
    writeFileSync(join(worktree.path, "a.txt"), "edited\n");
    writeFileSync(join(worktree.path, "new file.txt"), "n\n");
    const dirty = await isWorktreeDirty(worktree);
    expect(dirty.ok && dirty.value.dirty).toBe(true);
    expect(dirty.ok && dirty.value.files.sort()).toEqual([
      "a.txt",
      "new file.txt",
    ]);
  });
});

describe("discardWorktree and leftovers (W6d)", () => {
  it("removes the folder and its registration", async () => {
    const worktree = await mustEnsure();
    const removed = await discardWorktree(world.reposFolder, worktree.path);
    expect(removed).toEqual({ ok: true, value: { removed: true } });
    expect(existsSync(worktree.path)).toBe(false);
    expect(git(world.clone, "worktree", "list", "--porcelain")).not.toContain(
      "sanctum-worktrees",
    );
    expect(await listLeftovers(world.reposFolder)).toEqual([]);
  });

  it("refuses a path outside the worktree folder", async () => {
    const outside = join(world.root, "outside");
    mkdirSync(outside);
    const result = await discardWorktree(world.reposFolder, outside);
    expect(result.ok === false && result.failure.reason).toBe(
      "worktree_not_managed",
    );
    expect(existsSync(outside)).toBe(true);
    const clone = await discardWorktree(world.reposFolder, world.clone);
    expect(clone.ok === false && clone.failure.reason).toBe(
      "worktree_not_managed",
    );
    expect(existsSync(join(world.clone, ".git"))).toBe(true);
  });

  it("refuses a folder with a managed name and someone's files but no registration", async () => {
    const fake = join(worktreesRoot(world.reposFolder), "world-9-abcdef");
    mkdirSync(fake, { recursive: true });
    writeFileSync(join(fake, "notes.txt"), "not ours");
    const result = await discardWorktree(world.reposFolder, fake);
    expect(result.ok === false && result.failure.reason).toBe(
      "worktree_not_managed",
    );
    expect(existsSync(join(fake, "notes.txt"))).toBe(true);
  });

  it("removes a leftover folder (managed name, registration gone, git pointer kept)", async () => {
    const worktree = await mustEnsure();
    // Break the registration the way a half-finished removal does.
    rmSync(join(world.clone, ".git", "worktrees"), {
      recursive: true,
      force: true,
    });
    expect(
      (await listLeftovers(world.reposFolder)).map((l) => l.kind),
    ).toContain("folder_without_registration");
    const removed = await discardWorktree(world.reposFolder, worktree.path);
    expect(removed.ok).toBe(true);
    expect(existsSync(worktree.path)).toBe(false);
  });

  it("refuses while a run holds the lock", async () => {
    const worktree = await mustEnsure();
    writeFileSync(
      `${worktree.path}.lock`,
      JSON.stringify({ pid: process.pid, startedAt: "x", kind: "review" }),
    );
    const result = await discardWorktree(world.reposFolder, worktree.path);
    expect(result.ok === false && result.failure.reason).toBe(
      "run_in_progress",
    );
    expect(existsSync(worktree.path)).toBe(true);
  });

  it("lists an orphan folder, an orphan registration and a stale lock, read-only", async () => {
    const orphanFolder = join(
      worktreesRoot(world.reposFolder),
      "orphan-1-aaaaaa",
    );
    mkdirSync(orphanFolder, { recursive: true });
    const gone = await mustEnsure();
    rmSync(gone.path, { recursive: true, force: true });
    writeFileSync(
      join(worktreesRoot(world.reposFolder), "world-5-bbbbbb.lock"),
      JSON.stringify({ pid: 2_000_000_000, startedAt: "x", kind: "fix" }),
    );

    const before = readdirSync(worktreesRoot(world.reposFolder)).sort();
    const leftovers = await listLeftovers(world.reposFolder);
    const kinds = leftovers.map((l) => l.kind).sort();
    expect(kinds).toEqual([
      "folder_without_registration",
      "registration_without_folder",
      "stale_lock",
    ]);
    expect(readdirSync(worktreesRoot(world.reposFolder)).sort()).toEqual(
      before,
    );
  });

  it("discards a worktree whose folder is already gone by pruning its registration", async () => {
    const worktree = await mustEnsure();
    rmSync(worktree.path, { recursive: true, force: true });
    const result = await ensure();
    // A registration without a folder is pruned and the worktree made again.
    expect(result.ok).toBe(true);
  });
});

describe("paths inside a worktree", () => {
  it("safeRelativePath and isInsideWorktree refuse every outside form", () => {
    for (const bad of [
      "",
      "/etc/passwd",
      "C:\\Windows\\win.ini",
      "C:/x",
      "\\\\server\\share\\x",
      "../x",
      "a/../../x",
      "a\0b",
      "..",
    ])
      expect(safeRelativePath(bad), bad).toBeNull();
    expect(safeRelativePath("src\\a.ts")).toBe("src/a.ts");
    expect(safeRelativePath("./src//a.ts")).toBe("src/a.ts");
    expect(isInsideWorktree("/w/p", "src/a.ts")).toBe(true);
    expect(isInsideWorktree("/w/p", "../p2/a.ts")).toBe(false);
    expect(isInsideWorktree("/w/p", "a/../../x")).toBe(false);
  });

  it("resolveInsideWorktree accepts a file and refuses a symlink that leaves", async () => {
    const worktree = await mustEnsure();
    const ok = await resolveInsideWorktree(worktree, "a.txt");
    expect(ok.ok).toBe(true);
    expect((await resolveInsideWorktree(worktree, "missing.txt")).ok).toBe(
      false,
    );
    expect((await resolveInsideWorktree(worktree, "../x")).ok).toBe(false);
    const outside = join(world.root, "secret.txt");
    writeFileSync(outside, "secret");
    try {
      const { symlinkSync } = await import("node:fs");
      symlinkSync(outside, join(worktree.path, "link.txt"));
    } catch {
      return; // symbolic links need a privilege on some Windows machines
    }
    const escaped = await resolveInsideWorktree(worktree, "link.txt");
    expect(escaped.ok).toBe(false);
  });
});

describe("Windows and size cases", () => {
  it("W8 works with spaces and non-ASCII characters in the repos folder path", async () => {
    world.cleanup();
    world = makeWorld({ reposName: "répos folder ünï" });
    publishPullRef(world, 7, world.featSha);
    const worktree = await mustEnsure();
    expect(git(worktree.path, "rev-parse", "HEAD")).toBe(world.featSha);
    expect((await discardWorktree(world.reposFolder, worktree.path)).ok).toBe(
      true,
    );
  });

  it.skipIf(process.platform !== "win32")(
    "W9 works with a worktree path of about 200 characters and refuses a longer one up front",
    async () => {
      world.cleanup();
      world = makeWorld({ reposName: `${"x".repeat(50)}/${"y".repeat(60)}` });
      publishPullRef(world, 7, world.featSha);
      const worktree = await mustEnsure();
      expect(worktree.path.length).toBeGreaterThan(150);
      expect(worktree.path.length).toBeLessThanOrEqual(205);
      expect(existsSync(join(worktree.path, "b.txt"))).toBe(true);
      expect((await discardWorktree(world.reposFolder, worktree.path)).ok).toBe(
        true,
      );

      // Git for Windows cannot make a longer one ("'$GIT_DIR' too big"): refused before any git call.
      world.cleanup();
      world = makeWorld({ reposName: `${"x".repeat(80)}/${"y".repeat(70)}` });
      publishPullRef(world, 7, world.featSha);
      const result = await ensure();
      expect(result.ok === false && result.failure.reason).toBe(
        "repos_folder_unusable",
      );
      expect(result.ok === false && result.failure.detail).toMatch(
        /shorter repos folder/,
      );
      expect(existsSync(worktreesRoot(world.reposFolder))).toBe(false);
    },
  );

  it.skipIf(process.platform !== "win32")(
    "W12 reports worktree_locked while a program holds a file or folder, then discards once it is released",
    async () => {
      const worktree = await mustEnsure();
      const holder = spawn(
        process.execPath,
        ["-e", "setInterval(() => {}, 1000)"],
        {
          cwd: worktree.path,
          stdio: "ignore",
          windowsHide: true,
        },
      );
      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const locked = await discardWorktree(world.reposFolder, worktree.path);
        expect(locked.ok === false && locked.failure.reason).toBe(
          "worktree_locked",
        );
        expect(existsSync(worktree.path)).toBe(true);
      } finally {
        holder.kill();
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      expect((await discardWorktree(world.reposFolder, worktree.path)).ok).toBe(
        true,
      );
    },
    60_000,
  );

  it("W13 a fresh worktree is clean under core.autocrlf=true, and a CRLF copy is not a phantom change", async () => {
    git(
      world.root,
      "config",
      "--file",
      world.gitconfig,
      "core.autocrlf",
      "true",
    );
    const worktree = await mustEnsure();
    expect(await isWorktreeDirty(worktree)).toEqual({
      ok: true,
      value: { dirty: false, files: [] },
    });
    expect((await mustEnsure()).outcome).toBe("reused");
    // With autocrlf on, git treats a CRLF copy of an LF file as unchanged: no phantom change.
    writeFileSync(join(worktree.path, "a.txt"), "a\r\nchanged\r\n");
    const same = await isWorktreeDirty(worktree);
    expect(same.ok && same.value.dirty).toBe(false);
  });

  it("W13 with core.autocrlf=false the same CRLF bytes are a real change and are reported", async () => {
    const worktree = await mustEnsure();
    writeFileSync(join(worktree.path, "a.txt"), "a\r\nchanged\r\n");
    const differs = await isWorktreeDirty(worktree);
    expect(differs.ok && differs.value.files).toEqual(["a.txt"]);
  });

  it("W14 prepares a worktree of ordinary size within the limits of SC-002", async () => {
    const big = addBulk(world, "feat/x", 500, 100 * 1024);
    publishPullRef(world, 7, big);
    const first = Date.now();
    const created = await mustEnsure({ headOid: big });
    const createMs = Date.now() - first;
    expect(created.outcome).toBe("created");
    expect(createMs).toBeLessThan(60_000);
    const second = Date.now();
    const reused = await mustEnsure({ headOid: big });
    const reuseMs = Date.now() - second;
    expect(reused.outcome).toBe("reused");
    expect(reuseMs).toBeLessThan(10_000);
    console.info(
      `W14 timing: create ${createMs} ms, reuse ${reuseMs} ms (500 files, about 50 MB)`,
    );
  }, 120_000);
});

describe("the base commit", () => {
  it("is fetched when the base branch has moved on and the clone does not have it", async () => {
    const newBase = advanceRemote(world, "main");
    expect(() =>
      git(world.clone, "cat-file", "-e", `${newBase}^{commit}`),
    ).toThrow();
    const worktree = await mustEnsure({ baseOid: newBase });
    expect(worktree.outcome).toBe("created");
    expect(git(worktree.path, "cat-file", "-t", newBase)).toBe("commit");
  });
});
