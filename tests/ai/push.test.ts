import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkPushTarget, classifyPushOutput } from "@/lib/ai/push-guard";
import type { PrTarget } from "@/lib/ai/types";

vi.mock("@/server/ai/git", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/ai/git")>();
  return { ...actual, git: vi.fn(actual.git) };
});

import { git as runGit } from "@/server/ai/git";
import { pushHead } from "@/server/ai/push";
import { ensureWorktree } from "@/server/ai/worktree";
import {
  advanceRemote,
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
  vi.mocked(runGit).mockClear();
});
afterEach(() => world.cleanup());

async function worktreeWithCommit(overrides: Partial<PrTarget> = {}) {
  const target = targetFor(world, overrides);
  const made = await ensureWorktree(world.reposFolder, target);
  if (!made.ok) throw new Error(made.failure.reason);
  const wt = made.value;
  writeFileSync(join(wt.path, "fix.txt"), "fixed\n");
  git(wt.path, "add", "fix.txt");
  git(wt.path, "commit", "-q", "-m", "fix it");
  return { target, wt, head: git(wt.path, "rev-parse", "HEAD") };
}

const remoteTip = (branch: string) =>
  git(join(world.root, "origin.git"), "rev-parse", `refs/heads/${branch}`);

function hook(text: string) {
  const dir = join(world.root, "origin.git", "hooks");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "pre-receive");
  writeFileSync(file, `#!/bin/sh\n${text}\n`);
  chmodSync(file, 0o755);
}

describe("P1 a normal push", () => {
  it("updates the PR head branch and leaves the user's clone alone", async () => {
    const { target, wt, head } = await worktreeWithCommit();
    const before = snapshot(world.clone);
    const result = await pushHead({ worktree: wt, target });
    expect(result).toEqual({
      outcome: "pushed",
      pushedOid: head,
      branch: "feat/x",
      repo: "octo/world",
    });
    expect(remoteTip("feat/x")).toBe(head);
    // The push also moves the clone's remote-tracking ref of that branch (git does this for any
    // push through a linked worktree); nothing else of the user's checkout changes.
    const after = snapshot(world.clone);
    expect({ ...after, refs: "" }).toEqual({ ...before, refs: "" });
    const changed = after.refs
      .split("\n")
      .filter((line) => !before.refs.split("\n").includes(line));
    expect(changed).toEqual([`refs/remotes/origin/feat/x ${head}`]);
  });

  it("runs exactly the fixed command, with the branch as the only variable", async () => {
    const { target, wt } = await worktreeWithCommit();
    await pushHead({ worktree: wt, target });
    const pushes = vi
      .mocked(runGit)
      .mock.calls.map((call) => call[0])
      .filter((args) => args.includes("push"));
    expect(pushes).toEqual([
      ["-C", wt.path, "push", "--", "origin", "HEAD:refs/heads/feat/x"],
    ]);
  });
});

describe("P2 the branch moved", () => {
  it("is refused as push_branch_moved, never retried, never forced", async () => {
    const { target, wt } = await worktreeWithCommit();
    const moved = advanceRemote(world, "feat/x");
    vi.mocked(runGit).mockClear();
    const result = await pushHead({ worktree: wt, target });
    expect(result).toMatchObject({
      outcome: "failed",
      failure: { reason: "push_branch_moved", changed: "nothing" },
    });
    expect(remoteTip("feat/x")).toBe(moved);
    const calls = vi.mocked(runGit).mock.calls.map((call) => call[0]);
    expect(calls.filter((args) => args.includes("push"))).toHaveLength(1);
    for (const arg of calls.flat())
      expect(arg).not.toMatch(/^(--force|-f$|\+|--delete|--mirror)/);
  });
});

describe("P3 refused before any git call", () => {
  const cases: [string, Partial<PrTarget>, string][] = [
    ["a fork", { headRepo: "someone/world" }, "fork_unsupported"],
    ["an empty branch", { headRefName: "" }, "push_refused"],
    ["a branch starting with -", { headRefName: "-x" }, "push_refused"],
    [
      "an option-like branch",
      { headRefName: "--upload-pack=x" },
      "push_refused",
    ],
    ["a branch with a space", { headRefName: "a b" }, "push_refused"],
    ["a branch with ..", { headRefName: "a..b" }, "push_refused"],
    ["a branch ending in .lock", { headRefName: "a.lock" }, "push_refused"],
    ["a branch ending in /", { headRefName: "a/" }, "push_refused"],
    ["a branch with @{", { headRefName: "a@{1}" }, "push_refused"],
    ["a branch with a backslash", { headRefName: "a\\b" }, "push_refused"],
    ["the base branch", { headRefName: "main" }, "push_refused"],
  ];
  it.each(cases)("%s", async (_name, overrides, reason) => {
    const { target, wt } = await worktreeWithCommit();
    vi.mocked(runGit).mockClear();
    const result = await pushHead({
      worktree: wt,
      target: { ...target, ...overrides },
    });
    expect(result).toMatchObject({
      outcome: "failed",
      failure: { reason, changed: "nothing" },
    });
    expect(vi.mocked(runGit)).not.toHaveBeenCalled();
    expect(remoteTip("feat/x")).toBe(world.featSha);
  });

  it("refuses an origin that is not the PR's repository", async () => {
    const { target, wt } = await worktreeWithCommit();
    const result = await pushHead({
      worktree: wt,
      target: { ...target, cloneUrl: "https://github.com/octo/other.git" },
    });
    expect(result).toMatchObject({
      outcome: "failed",
      failure: { reason: "push_refused" },
    });
    expect(
      vi
        .mocked(runGit)
        .mock.calls.some((call) => (call[0] as string[]).includes("push")),
    ).toBe(false);
  });

  it("refuses a folder that is not a managed worktree", async () => {
    const { target, wt } = await worktreeWithCommit();
    const result = await pushHead({
      worktree: { ...wt, path: world.clone },
      target,
    });
    expect(result).toMatchObject({
      outcome: "failed",
      failure: { reason: "push_refused" },
    });
  });

  it("has no option for force, remote or refspec", async () => {
    const { target, wt } = await worktreeWithCommit();
    const input = { worktree: wt, target };
    // @ts-expect-error pushHead takes no force option
    void pushHead({ ...input, force: true }).catch(() => undefined);
    // @ts-expect-error pushHead takes no remote option
    void pushHead({ ...input, remote: "other" }).catch(() => undefined);
    // @ts-expect-error pushHead takes no refspec option
    void pushHead({ ...input, refspec: "+a:b" }).catch(() => undefined);
    expect(true).toBe(true);
  });
});

describe("the branch rules agree with git", () => {
  it("accepts and refuses the same names as git check-ref-format --branch (we also refuse @ and HEAD)", () => {
    const names = [
      "feat/a.b-c",
      "feat/ünï.v2-a_b",
      "fix/123",
      "weird#name",
      "a..b",
      "a b",
      "a~b",
      "a^b",
      "a:b",
      "a?b",
      "a*b",
      "a[b",
      "a.lock",
      "/a",
      "a//b",
      ".a",
      "a.",
    ];
    for (const name of names) {
      let gitSays = true;
      try {
        git(world.root, "check-ref-format", "--branch", name);
      } catch {
        gitSays = false;
      }
      const ours = checkPushTarget(targetFor(world, { headRefName: name })).ok;
      expect({ name, ours }).toEqual({ name, ours: gitSays });
    }
  });
});

describe("P4 unusual but legal names are data", () => {
  it.each(["feat/a.b-c", "feat/ünï", "fix/123", "weird#name"])(
    "pushes to %s",
    async (name) => {
      git(join(world.root, "origin.git"), "branch", name, world.featSha);
      const { target, wt, head } = await worktreeWithCommit({
        headRefName: name,
      });
      const result = await pushHead({ worktree: wt, target });
      expect(result).toMatchObject({ outcome: "pushed", branch: name });
      expect(remoteTip(name)).toBe(head);
    },
    60_000,
  );
});

describe("P5 and P6 the remote says no", () => {
  it("classifies a refused sign-in as push_credentials, without waiting for a prompt", async () => {
    hook('echo "Authentication failed" >&2\nexit 1');
    const { target, wt } = await worktreeWithCommit();
    const result = await pushHead({ worktree: wt, target });
    expect(result).toMatchObject({
      outcome: "failed",
      failure: { reason: "push_credentials", changed: "nothing" },
    });
    expect(remoteTip("feat/x")).toBe(world.featSha);
  });

  it("classifies an unreachable remote without hanging", async () => {
    const { wt } = await worktreeWithCommit();
    const url = "https://127.0.0.1:1/octo/world.git";
    git(world.clone, "remote", "set-url", "origin", url);
    const result = await pushHead({
      worktree: wt,
      target: targetFor(world, { cloneUrl: url }),
    });
    expect(result).toMatchObject({ outcome: "failed" });
    if (result.outcome === "failed")
      expect(["push_credentials", "push_rejected"]).toContain(
        result.failure.reason,
      );
  }, 60_000);

  it("classifies a declining pre-receive hook as push_rejected with a redacted excerpt", async () => {
    hook(
      'echo "protected branch, ghp_abcdefghijklmnopqrstuvwxyz0123456789 declined" >&2\nexit 1',
    );
    const { target, wt } = await worktreeWithCommit();
    const result = await pushHead({ worktree: wt, target });
    expect(result).toMatchObject({
      outcome: "failed",
      failure: { reason: "push_rejected" },
    });
    if (result.outcome === "failed") {
      expect(result.failure.detail).toContain("protected branch");
      expect(result.failure.detail).not.toContain("ghp_abcdefghijkl");
    }
  });
});

describe("classifyPushOutput", () => {
  it.each([
    [0, "", null],
    [1, "! [rejected] feat/x -> feat/x (fetch first)", "push_branch_moved"],
    [1, "! [rejected] a -> a (non-fast-forward)", "push_branch_moved"],
    [128, "fatal: Authentication failed for 'x'", "push_credentials"],
    [128, "fatal: could not read Username", "push_credentials"],
    [128, "fatal: terminal prompts disabled", "push_credentials"],
    [1, "Permission denied (publickey).", "push_credentials"],
    [
      1,
      "remote: error: GH006: Protected branch update failed",
      "push_rejected",
    ],
    [
      1,
      "! [remote rejected] a -> a (pre-receive hook declined)",
      "push_rejected",
    ],
    // texts git printed on this machine in the live proof (evidence.md, "Live push")
    [
      1,
      "! [rejected]        HEAD -> scratch/push-proof (fetch first)\nerror: failed to push some refs to 'https://github.com/o/r.git'",
      "push_branch_moved",
    ],
    [
      128,
      "fatal: could not read Password for 'https://o@github.com': terminal prompts disabled",
      "push_credentials",
    ],
    [1, "something odd", "internal"],
  ])("exit %s %s", (code, text, reason) => {
    const result = classifyPushOutput(code, text);
    if (reason === null) expect(result).toBeNull();
    else expect(result?.reason).toBe(reason);
  });
});
