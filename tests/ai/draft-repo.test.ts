import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  assertDraftRepository,
  parseTestRepository,
} from "@/lib/ai/draft-repo";
import {
  assertDraftClonePath,
  assertDraftWorktree,
} from "@/server/ai/draft-guard";
import { ensureWorktree } from "@/server/ai/worktree";
import {
  git,
  makeWorld,
  publishPullRef,
  targetFor,
  type World,
} from "../support/git-fixtures";

// FR-033, constitution XV: live proofs touch only the draft test repository.

const DOC = [
  "# Test repository",
  "",
  "| | |",
  "|---|---|",
  "| Repository | `luongnguyentrinh-kms/TestPR` |",
  "| URL | https://github.com/luongnguyentrinh-kms/TestPR |",
].join("\n");

describe("parseTestRepository", () => {
  it("reads the Repository row of the real docs/test-repository.md", () => {
    const real = readFileSync("docs/test-repository.md", "utf8");
    const draft = parseTestRepository(real);
    expect(draft).toMatchObject({
      owner: "luongnguyentrinh-kms",
      repo: "TestPR",
    });
    expect(draft?.key).toBe("github.com/luongnguyentrinh-kms/testpr");
  });

  it("gives null for a malformed file", () => {
    for (const bad of [
      "",
      "no table here",
      "| Repository | not a repo |",
      "| Repo | a/b |",
    ])
      expect(parseTestRepository(bad), bad).toBeNull();
  });
});

describe("assertDraftRepository", () => {
  it("accepts the draft repository in every spelling and with a PR number", () => {
    for (const candidate of [
      "luongnguyentrinh-kms/TestPR",
      "LuongNguyenTrinh-KMS/testpr#12",
      "https://github.com/luongnguyentrinh-kms/TestPR.git",
      "git@github.com:luongnguyentrinh-kms/TestPR.git",
      "https://user:pw@github.com/luongnguyentrinh-kms/testpr/",
    ])
      expect(assertDraftRepository(candidate, DOC).ok, candidate).toBe(true);
  });

  it("refuses any other repository, naming the document", () => {
    for (const candidate of [
      "luricisme/Web_GithubSanctum",
      "luongnguyentrinh-kms/TestPR2",
      "other/TestPR#3",
      "https://github.com/someone/else.git",
      "https://gitlab.com/luongnguyentrinh-kms/TestPR",
      "/some/local/path.git",
      "",
    ]) {
      const result = assertDraftRepository(candidate, DOC);
      expect(result.ok, candidate).toBe(false);
      if (!result.ok)
        expect(result.message).toContain("docs/test-repository.md");
    }
  });

  it("refuses everything when the document is missing or malformed", () => {
    for (const doc of [null, "", "| Repository | nope |"]) {
      const result = assertDraftRepository("luongnguyentrinh-kms/TestPR", doc);
      expect(result.ok).toBe(false);
      if (!result.ok)
        expect(result.message).toContain("docs/test-repository.md");
    }
  });
});

describe("clone and worktree paths", () => {
  let world: World;
  beforeEach(() => {
    world = makeWorld();
    publishPullRef(world, 7, world.featSha);
  });
  afterEach(() => world.cleanup());

  it("refuses a clone whose origin is another repository, and a worktree made from it", async () => {
    const clone = await assertDraftClonePath(world.clone, DOC);
    expect(clone.ok).toBe(false);
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error(made.failure.reason);
    const worktree = await assertDraftWorktree(
      made.value.path,
      world.reposFolder,
      DOC,
    );
    expect(worktree.ok).toBe(false);
    if (!worktree.ok) expect(worktree.message).toContain("constitution XV");
  });

  it("accepts a clone and a worktree whose origin is the draft repository", async () => {
    const made = await ensureWorktree(world.reposFolder, targetFor(world));
    if (!made.ok) throw new Error(made.failure.reason);
    git(
      world.clone,
      "remote",
      "set-url",
      "origin",
      "https://github.com/luongnguyentrinh-kms/TestPR.git",
    );
    expect((await assertDraftClonePath(world.clone, DOC)).ok).toBe(true);
    expect(
      (await assertDraftWorktree(made.value.path, world.reposFolder, DOC)).ok,
    ).toBe(true);
  });

  it("refuses a path that is not a worktree of the repos folder", async () => {
    git(
      world.clone,
      "remote",
      "set-url",
      "origin",
      "https://github.com/luongnguyentrinh-kms/TestPR.git",
    );
    const result = await assertDraftWorktree(
      world.clone,
      world.reposFolder,
      DOC,
    );
    expect(result.ok).toBe(false);
    expect(
      (await assertDraftClonePath(join(world.root, "nowhere"), DOC)).ok,
    ).toBe(false);
  });
});
