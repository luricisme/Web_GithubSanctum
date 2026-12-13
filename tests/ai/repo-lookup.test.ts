import { createServer, type Server } from "node:http";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensureClone, findClone } from "@/server/ai/repo-lookup";
import { git, makeWorld, targetFor, type World } from "../support/git-fixtures";

let world: World;
beforeEach(() => {
  world = makeWorld({ cloneName: "some-other-name" });
});
afterEach(() => world.cleanup());

const emptyRepos = () => {
  const folder = join(world.root, "empty-repos");
  mkdirSync(folder, { recursive: true });
  return folder;
};

describe("findClone", () => {
  it("W1 finds a clone by its remote although the folder is named differently", async () => {
    const found = await findClone(world.reposFolder, targetFor(world));
    expect(found).toEqual({ ok: true, value: { path: world.clone } });
  });

  it("gives null when there is no clone", async () => {
    expect(await findClone(emptyRepos(), targetFor(world))).toEqual({
      ok: true,
      value: null,
    });
  });

  it("reports two clones of one remote as ambiguous and lists both", async () => {
    const second = join(world.reposFolder, "second");
    git(world.root, "clone", "-q", world.origin, second);
    const found = await findClone(world.reposFolder, targetFor(world));
    expect(found.ok).toBe(false);
    if (!found.ok) {
      expect(found.failure.reason).toBe("repo_ambiguous");
      expect(found.failure.detail).toContain("some-other-name");
      expect(found.failure.detail).toContain("second");
    }
  });

  it("never returns the worktree folder or anything inside it", async () => {
    const repos = emptyRepos();
    const hidden = join(repos, ".sanctum-worktrees", "world-7-abcdef");
    mkdirSync(join(repos, ".sanctum-worktrees"), { recursive: true });
    git(world.root, "clone", "-q", world.origin, hidden);
    expect(await findClone(repos, targetFor(world))).toEqual({
      ok: true,
      value: null,
    });
  });

  it("does not use a plain folder or a clone of another repository", async () => {
    const repos = emptyRepos();
    mkdirSync(join(repos, "world"));
    writeFileSync(join(repos, "world", "readme.txt"), "not a clone");
    const other = join(world.root, "other.git");
    git(world.root, "init", "-q", "--bare", other);
    git(
      world.root,
      "clone",
      "-q",
      other.replace(/\\/g, "/"),
      join(repos, "world-similar"),
    );
    expect(await findClone(repos, targetFor(world))).toEqual({
      ok: true,
      value: null,
    });
  });

  it("refuses a repos folder that is unset, missing or a file, and creates nothing", async () => {
    for (const value of [undefined, null, "", "   "]) {
      const result = await findClone(value, targetFor(world));
      expect(result.ok === false && result.failure.reason).toBe(
        "repos_folder_unset",
      );
    }
    const missing = join(world.root, "no-such-folder");
    const result = await findClone(missing, targetFor(world));
    expect(result.ok === false && result.failure.reason).toBe(
      "repos_folder_unusable",
    );
    expect(existsSync(missing)).toBe(false);

    const file = join(world.root, "a-file");
    writeFileSync(file, "x");
    const onFile = await findClone(file, targetFor(world));
    expect(onFile.ok === false && onFile.failure.reason).toBe(
      "repos_folder_unusable",
    );
  });
});

describe("ensureClone", () => {
  it("W2 clones into the repos folder when missing and reports progress", async () => {
    const repos = emptyRepos();
    const lines: string[] = [];
    const result = await ensureClone(repos, targetFor(world), (line) =>
      lines.push(line),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.cloned).toBe(true);
      expect(result.value.path).toBe(join(repos, "world"));
      expect(existsSync(join(result.value.path, ".git"))).toBe(true);
    }
    expect(lines.length).toBeGreaterThan(0);
    // The second call finds it and clones nothing.
    const again = await ensureClone(repos, targetFor(world));
    expect(again.ok && again.value.cloned).toBe(false);
  });

  it("uses a suffix when the folder name belongs to another repository", async () => {
    const repos = emptyRepos();
    mkdirSync(join(repos, "world"));
    const result = await ensureClone(repos, targetFor(world));
    expect(result.ok && result.value.path).toBe(join(repos, "world-2"));
  });

  it("leaves nothing behind when the remote does not exist", async () => {
    const repos = emptyRepos();
    const missingRemote = `${world.root.replace(/\\/g, "/")}/nope.git`;
    const result = await ensureClone(
      repos,
      targetFor(world, { cloneUrl: missingRemote }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.failure.reason).toBe("clone_failed");
    expect(readdirSync(repos)).toEqual([]);
  });

  it("refuses an unusable repos folder without creating anything", async () => {
    const missing = join(world.root, "nope");
    const result = await ensureClone(missing, targetFor(world));
    expect(result.ok === false && result.failure.reason).toBe(
      "repos_folder_unusable",
    );
    expect(existsSync(missing)).toBe(false);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "refuses a folder that is not writable",
    async () => {
      const repos = emptyRepos();
      chmodSync(repos, 0o555);
      try {
        const result = await ensureClone(repos, targetFor(world));
        expect(result.ok === false && result.failure.reason).toBe(
          "repos_folder_unusable",
        );
      } finally {
        chmodSync(repos, 0o755);
      }
    },
  );

  describe("a remote that wants a login (FR-026, W2c)", () => {
    let server: Server;
    let url: string;
    beforeEach(async () => {
      server = createServer((_req, res) => {
        res.statusCode = 401;
        res.setHeader("WWW-Authenticate", 'Basic realm="test"');
        res.end();
      });
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      url = `http://127.0.0.1:${port}/octo/world.git`;
    });
    afterEach(
      () => new Promise<void>((resolve) => server.close(() => resolve())),
    );

    it("gives git_credentials, does not wait for a person and leaves nothing behind", async () => {
      const repos = emptyRepos();
      const started = Date.now();
      const result = await ensureClone(
        repos,
        targetFor(world, { cloneUrl: url }),
      );
      expect(Date.now() - started).toBeLessThan(20_000);
      expect(result.ok === false && result.failure.reason).toBe(
        "git_credentials",
      );
      expect(readdirSync(repos)).toEqual([]);
    });
  });
});
