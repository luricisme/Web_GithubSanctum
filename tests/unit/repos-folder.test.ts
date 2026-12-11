import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { reposFolderSchema } from "@/lib/settings/schema";
import {
  checkFolder,
  findClones,
  probeFolder,
} from "@/server/connections/repos-folder";

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "sanctum-folder-"));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function clone(path: string, url: string) {
  await mkdir(join(path, ".git"), { recursive: true });
  await writeFile(
    join(path, ".git", "config"),
    `[remote "origin"]\n\turl = ${url}\n`,
  );
}

describe("probeFolder", () => {
  it("reports a folder that does not exist", async () => {
    expect(await probeFolder(join(root, "missing"))).toEqual({
      exists: false,
      isDirectory: false,
      writable: false,
    });
  });

  it("reports a file that is not a directory", async () => {
    const file = join(root, "file.txt");
    await writeFile(file, "x");
    expect(await probeFolder(file)).toEqual({
      exists: true,
      isDirectory: false,
      writable: false,
    });
  });

  it("is writable, and leaves no probe file behind", async () => {
    expect(await probeFolder(root)).toEqual({
      exists: true,
      isDirectory: true,
      writable: true,
    });
    expect(await readdir(root)).toEqual([]);
  });
});

describe("findClones", () => {
  it("finds clones one and two levels down from both URL forms, case-insensitively", async () => {
    await clone(join(root, "web"), "https://github.com/Acme/Web.git");
    await clone(join(root, "group", "api"), "git@github.com:acme/API");
    await clone(join(root, "other"), "https://gitlab.com/acme/elsewhere.git");
    const found = await findClones(root);
    expect([...found.keys()].sort()).toEqual(["acme/api", "acme/web"]);
    expect(found.get("acme/web")).toBe(join(root, "web"));
  });

  it("skips a .git that is a file, such as a worktree", async () => {
    await mkdir(join(root, "wt"));
    await writeFile(join(root, "wt", ".git"), "gitdir: ../elsewhere");
    expect((await findClones(root)).size).toBe(0);
  });

  it("does not go deeper than grandchildren", async () => {
    await clone(join(root, "a", "b", "c"), "https://github.com/acme/deep.git");
    expect((await findClones(root)).size).toBe(0);
  });

  it("does not follow symbolic links", async () => {
    const outside = await mkdtemp(join(tmpdir(), "sanctum-outside-"));
    try {
      await clone(
        join(outside, "linked"),
        "https://github.com/acme/linked.git",
      );
      try {
        await symlink(outside, join(root, "link"), "junction");
      } catch {
        return; // links cannot be created here; nothing to check
      }
      expect((await findClones(root)).size).toBe(0);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("scans at most 500 directories", async () => {
    for (let i = 0; i < 520; i += 1)
      await mkdir(join(root, `d${String(i).padStart(3, "0")}`));
    await clone(join(root, "zzz"), "https://github.com/acme/late.git");
    expect((await findClones(root)).has("acme/late")).toBe(false);
  });
});

describe("checkFolder", () => {
  it("splits the inbox repositories into found clones and ones that would be cloned", async () => {
    await clone(join(root, "web"), "https://github.com/acme/web.git");
    const result = await checkFolder(root, ["acme/web", "acme/api"]);
    expect(result).toMatchObject({ exists: true, writable: true });
    expect(result.clones).toEqual([
      { repository: "acme/web", path: join(root, "web") },
    ]);
    expect(result.wouldClone).toEqual(["acme/api"]);
  });

  it("returns nothing for a folder that is not there", async () => {
    expect(await checkFolder(join(root, "nope"), ["acme/web"])).toMatchObject({
      exists: false,
      clones: [],
      wouldClone: [],
    });
  });
});

describe("the folder path is validated", () => {
  it("rejects relative paths, control characters, '..' and long paths", () => {
    for (const bad of [
      "repos",
      "./repos",
      "C:\\a\\..\\b",
      "C:\\a\nb",
      `C:\\${"x".repeat(300)}`,
      "",
    ]) {
      expect(reposFolderSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(reposFolderSchema.safeParse("C:\\Code\\repos").success).toBe(true);
  });
});
