import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findExecutable, spawnSafe } from "@/server/ai/process-tree";

let root: string;
const dir = (name: string) => {
  const path = join(root, name);
  mkdirSync(path, { recursive: true });
  return path;
};
const touch = (folder: string, file: string) => {
  const path = join(folder, file);
  writeFileSync(path, "");
  chmodSync(path, 0o755);
  return path;
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "resolve-exe-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("findExecutable on Windows rules (research R0, probe P7)", () => {
  it("finds copilot.exe and prefers the first PATH entry that has one", () => {
    const wrapperDir = dir("npm");
    touch(wrapperDir, "copilot.cmd");
    touch(wrapperDir, "copilot.ps1");
    touch(wrapperDir, "copilot");
    const shimDir = dir("vscode");
    const shim = touch(shimDir, "copilot.exe");
    const other = dir("other");
    touch(other, "copilot.exe");
    // The npm folder comes first on PATH but has no .exe, so the first .exe wins, as CreateProcess does.
    const resolved = findExecutable(
      "copilot",
      [wrapperDir, shimDir, other].join(";"),
      "win32",
    );
    expect(resolved).toEqual({ path: shim });
  });

  it("reports wrapperOnly when a folder holds only a .cmd or .ps1", () => {
    const wrapperDir = dir("npm");
    touch(wrapperDir, "copilot.cmd");
    touch(wrapperDir, "copilot.ps1");
    const resolved = findExecutable("copilot", wrapperDir, "win32");
    expect(resolved).not.toBeNull();
    expect(resolved).toHaveProperty("wrapperOnly");
  });

  it("returns null when nothing is there, and ignores relative PATH entries", () => {
    expect(findExecutable("copilot", dir("empty"), "win32")).toBeNull();
    expect(findExecutable("copilot", ".;relative\\bin", "win32")).toBeNull();
    expect(findExecutable("copilot", "", "win32")).toBeNull();
  });

  it("never returns a relative path", () => {
    const folder = dir("bin");
    touch(folder, "git.exe");
    const resolved = findExecutable("git", folder, "win32");
    expect(resolved && "path" in resolved && resolved.path).toMatch(
      /^[A-Za-z]:[\\/]|^\//,
    );
  });
});

describe("findExecutable on POSIX rules", () => {
  it.skipIf(process.platform === "win32")("needs the executable bit", () => {
    const folder = dir("bin");
    const path = join(folder, "tool");
    writeFileSync(path, "");
    chmodSync(path, 0o644);
    expect(findExecutable("tool", folder, "linux")).toBeNull();
    chmodSync(path, 0o755);
    expect(findExecutable("tool", folder, "linux")).toEqual({ path });
  });
});

describe("spawnSafe", () => {
  it("refuses a bare name and an argument with NUL", () => {
    expect(() => spawnSafe("copilot", [])).toThrow(/absolute/);
    expect(() => spawnSafe(process.execPath, ["a\0b"])).toThrow(/NUL/);
  });

  it("runs an absolute program without a shell and without a token", async () => {
    process.env.COPILOT_GITHUB_TOKEN = "must-not-reach-the-child";
    try {
      const child = spawnSafe(process.execPath, [
        "-e",
        "process.stdout.write(process.env.COPILOT_GITHUB_TOKEN ?? 'absent')",
      ]);
      let out = "";
      child.stdout?.on("data", (c) => (out += c));
      await new Promise((resolve) => child.once("close", resolve));
      expect(out).toBe("absent");
    } finally {
      delete process.env.COPILOT_GITHUB_TOKEN;
    }
  });
});
