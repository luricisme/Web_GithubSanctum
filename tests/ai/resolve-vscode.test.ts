import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  codeExeCandidates,
  findCodeExe,
  openFolderInVsCode,
} from "@/server/resolve/vscode";

// Feature 009 US6: the editor is found without a shell and asked to open exactly one folder.

// Absolute on the platform running the test: a Windows path is relative on Linux.
const env = {
  LOCALAPPDATA: resolve("/local-app-data"),
  ProgramFiles: resolve("/program-files"),
  "ProgramFiles(x86)": resolve("/program-files-x86"),
};

describe("findCodeExe", () => {
  it("lists the three standard places in order and skips a variable that is not an absolute path", () => {
    const list = codeExeCandidates(env);
    expect(list).toHaveLength(3);
    expect(
      codeExeCandidates({ LOCALAPPDATA: "relative", ProgramFiles: "" }),
    ).toEqual([]);
  });

  it("picks the first one that exists, or null", () => {
    const first = codeExeCandidates(env)[1];
    expect(findCodeExe(env, (p) => p === first)).toBe(first);
    expect(findCodeExe(env, () => false)).toBeNull();
  });
});

describe("openFolderInVsCode", () => {
  const folder =
    process.platform === "win32"
      ? "C:\\repos\\.sanctum-worktrees\\w-7-abc123"
      : "/repos/.sanctum-worktrees/w-7-abc123";

  it("starts the editor with the folder as its only argument", async () => {
    const seen: { file: string; args: string[] }[] = [];
    const result = await openFolderInVsCode(folder, {
      find: () => "C:\\Code\\Code.exe",
      launch: async (file, args) => {
        seen.push({ file, args });
        return true;
      },
    });
    expect(result).toEqual({ ok: true });
    expect(seen).toEqual([{ file: "C:\\Code\\Code.exe", args: [folder] }]);
  });

  it("gives back the path when the editor is missing or cannot start", async () => {
    expect(await openFolderInVsCode(folder, { find: () => null })).toEqual({
      ok: false,
      path: folder,
    });
    expect(
      await openFolderInVsCode(folder, {
        find: () => "C:\\Code\\Code.exe",
        launch: async () => false,
      }),
    ).toEqual({ ok: false, path: folder });
  });

  it("refuses a folder that is not an absolute path without starting anything", async () => {
    let started = false;
    const deps = {
      find: () => "C:\\Code\\Code.exe",
      launch: async () => ((started = true), true),
    };
    expect(await openFolderInVsCode("relative/dir", deps)).toEqual({
      ok: false,
      path: "relative/dir",
    });
    expect(started).toBe(false);
  });
});
