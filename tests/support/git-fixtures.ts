import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PrTarget } from "@/lib/ai/types";

// A throwaway world for the Copilot integration tests: a bare repository standing in for GitHub, a
// repos folder with a clone of it, and helpers to move the remote and to dirty a checkout. Real git,
// no network. The git configuration is private to the world, so the tests do not depend on (or
// change) the developer's own.

export type World = {
  root: string;
  /** Absolute path of the bare repository, with forward slashes: the test remote. */
  origin: string;
  reposFolder: string;
  /** Path of the clone made in the repos folder. */
  clone: string;
  gitconfig: string;
  featSha: string;
  mainSha: string;
  cleanup(): void;
};

function forward(path: string): string {
  return path.replace(/\\/g, "/");
}

export function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "core.longpaths=true", ...args], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function commit(cwd: string, file: string, text: string, message: string) {
  writeFileSync(join(cwd, file), text);
  git(cwd, "add", "--", file);
  git(cwd, "commit", "-q", "-m", message);
  return git(cwd, "rev-parse", "HEAD");
}

const SAVED: Record<string, string | undefined> = {};
const ENV_KEYS = [
  "GIT_CONFIG_GLOBAL",
  "GIT_CONFIG_NOSYSTEM",
  "GIT_CONFIG_COUNT",
];

export function makeWorld(
  options: { cloneName?: string; reposName?: string } = {},
): World {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "ai-world-")));
  const gitconfig = join(root, "gitconfig");
  writeFileSync(
    gitconfig,
    '[user]\n\tname = Test\n\temail = test@example.invalid\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n[protocol "file"]\n\tallow = always\n',
  );
  for (const key of ENV_KEYS) SAVED[key] = process.env[key];
  process.env.GIT_CONFIG_GLOBAL = gitconfig;
  process.env.GIT_CONFIG_NOSYSTEM = "1";
  delete process.env.GIT_CONFIG_COUNT;

  const originDir = join(root, "origin.git");
  mkdirSync(originDir);
  git(originDir, "init", "-q", "--bare", "-b", "main");
  const origin = forward(originDir);

  // The history is built with one `git fast-import` instead of a dozen commits: every git process
  // costs a few hundred milliseconds on Windows, and each test makes a world.
  const blob = (path: string, text: string) =>
    `M 100644 inline ${path}\ndata ${Buffer.byteLength(text)}\n${text}\n`;
  const meta = (ref: string, mark: number, message: string, from?: number) =>
    `commit refs/heads/${ref}\nmark :${mark}\ncommitter Test <test@example.invalid> ${1_700_000_000 + mark} +0000\ndata ${Buffer.byteLength(message)}\n${message}\n${from ? `from :${from}\n` : ""}`;
  const stream =
    meta("main", 1, "initial") +
    blob("README.md", "# World\n") +
    "\n" +
    meta("main", 2, "add a", 1) +
    blob("a.txt", "a\n") +
    "\n" +
    meta("feat/x", 3, "add b", 2) +
    blob("b.txt", "b\n") +
    "\n" +
    meta("feat/x", 4, "change a", 3) +
    blob("a.txt", "a\nchanged\n") +
    "\n";
  execFileSync("git", ["fast-import", "--quiet"], {
    cwd: originDir,
    input: stream,
    windowsHide: true,
    env: { ...process.env },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const [mainSha, featSha] = git(
    originDir,
    "rev-parse",
    "main",
    "feat/x",
  ).split(/\r?\n/);

  const reposFolder = join(root, options.reposName ?? "repos");
  mkdirSync(reposFolder, { recursive: true });
  const clone = join(reposFolder, options.cloneName ?? "world");
  git(root, "clone", "-q", origin, clone);

  return {
    root,
    origin,
    reposFolder,
    clone,
    gitconfig,
    featSha,
    mainSha,
    cleanup() {
      for (const key of ENV_KEYS) {
        if (SAVED[key] === undefined) delete process.env[key];
        else process.env[key] = SAVED[key];
      }
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

/**
 * `makeWorld` plus two source files on the feature branch with known text, so a fix answer can name exact
 * text to find (feature 009). `featSha` is the new tip.
 */
export function makeResolveWorld(
  options: { cloneName?: string; reposName?: string } = {},
): World {
  const world = makeWorld(options);
  const seed = join(world.root, "seed");
  git(world.root, "clone", "-q", "--branch", "feat/x", world.origin, seed);
  mkdirSync(join(seed, "src"), { recursive: true });
  writeFileSync(
    join(seed, "src", "cart.js"),
    "function total(items) {\n  let sum = 0;\n  for (const item of items) {\n    sum += item.price;\n  }\n  return sum;\n}\nmodule.exports = { total };\n",
  );
  writeFileSync(
    join(seed, "src", "util.js"),
    "function clamp(n, lo, hi) {\n  return Math.min(Math.max(n, lo), hi);\n}\nmodule.exports = { clamp };\n",
  );
  git(seed, "add", "-A");
  git(seed, "commit", "-q", "-m", "add sources");
  git(seed, "push", "-q", "origin", "HEAD:refs/heads/feat/x");
  world.featSha = git(seed, "rev-parse", "HEAD");
  rmSync(seed, { recursive: true, force: true, maxRetries: 5 });
  return world;
}

/** What GitHub exposes for a PR: a ref the app can fetch even when the branch is gone. */
export function publishPullRef(world: World, number: number, sha: string) {
  git(
    join(world.root, "origin.git"),
    "update-ref",
    `refs/pull/${number}/head`,
    sha,
  );
}

/** Push one more commit to `branch` from a second clone, so the remote moves. */
export function advanceRemote(world: World, branch: string): string {
  const other = join(
    world.root,
    `other-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  git(world.root, "clone", "-q", "--branch", branch, world.origin, other);
  const sha = commit(
    other,
    "moved.txt",
    `moved ${Date.now()}\n`,
    "moved on remote",
  );
  git(other, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
  rmSync(other, { recursive: true, force: true, maxRetries: 5 });
  return sha;
}

/** Push a commit with many files to `branch`, for the size and timing tests. */
export function addBulk(
  world: World,
  branch: string,
  files: number,
  bytes: number,
): string {
  const other = join(world.root, `bulk-${Date.now()}`);
  git(world.root, "clone", "-q", "--branch", branch, world.origin, other);
  mkdirSync(join(other, "bulk"), { recursive: true });
  for (let i = 0; i < files; i += 1) {
    const buffer = Buffer.alloc(bytes, i % 251);
    buffer.writeUInt32LE(i, 0);
    writeFileSync(join(other, "bulk", `f${i}.bin`), buffer);
  }
  git(other, "add", "-A");
  git(other, "commit", "-q", "-m", "bulk");
  const sha = git(other, "rev-parse", "HEAD");
  git(other, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
  rmSync(other, { recursive: true, force: true, maxRetries: 5 });
  return sha;
}

/** A modified tracked file, an untracked file and a staged file in a checkout. */
export function dirtyOwnCheckout(checkout: string) {
  writeFileSync(join(checkout, "README.md"), "# World\nlocal edit\n");
  writeFileSync(join(checkout, "untracked.txt"), "scratch\n");
  writeFileSync(join(checkout, "staged.txt"), "staged\n");
  git(checkout, "add", "--", "staged.txt");
}

function hashTree(dir: string, out: string[], prefix = "") {
  for (const entry of readdirSync(dir).sort()) {
    if (entry === ".git") continue;
    const full = join(dir, entry);
    const info = statSync(full);
    if (info.isDirectory()) hashTree(full, out, `${prefix}${entry}/`);
    else
      out.push(
        `${prefix}${entry}:${createHash("sha256").update(readFileSync(full)).digest("hex")}`,
      );
  }
}

export type Snapshot = {
  head: string;
  branch: string;
  status: string;
  staged: string;
  refs: string;
  files: string[];
};

/** Everything about a checkout that a run, a worktree or a push must leave alone. */
export function snapshot(dir: string): Snapshot {
  const files: string[] = [];
  hashTree(dir, files);
  const isRepo = (() => {
    try {
      git(dir, "rev-parse", "--git-dir");
      return true;
    } catch {
      return false;
    }
  })();
  return {
    head: isRepo ? git(dir, "rev-parse", "HEAD") : "",
    branch: isRepo ? git(dir, "rev-parse", "--abbrev-ref", "HEAD") : "",
    status: isRepo
      ? git(dir, "status", "--porcelain=v1", "-z", "--untracked-files=all")
      : "",
    staged: isRepo ? git(dir, "ls-files", "--stage") : "",
    refs: isRepo
      ? git(
          dir,
          "for-each-ref",
          "--format=%(refname) %(objectname)",
          "refs/heads",
          "refs/remotes",
        )
      : "",
    files,
  };
}

/** A PrTarget for the world's `feat/x` branch (a same-repository PR). */
export function targetFor(
  world: World,
  overrides: Partial<PrTarget> = {},
): PrTarget {
  return {
    owner: "octo",
    repo: "world",
    number: 7,
    headOid: world.featSha,
    baseOid: world.mainSha,
    headRefName: "feat/x",
    baseRefName: "main",
    headRepo: "octo/world",
    baseRepo: "octo/world",
    cloneUrl: world.origin,
    ...overrides,
  };
}
