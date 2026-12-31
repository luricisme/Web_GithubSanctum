import { describe, expect, it } from "vitest";
import {
  getAutostart,
  parseQuery,
  RUN_KEY,
  setAutostart,
  startCommand,
  VALUE_NAME,
} from "@/server/autostart";
import type { CommandResult, ToolRunner } from "@/server/exec";
import { installBridge, removeBridge } from "../support/desktop-bridge";

// A stand-in for reg.exe that keeps one value in memory and records every command line.
function fakeRegistry(initial: string | null = null, keepWrites = true) {
  let data = initial;
  const calls: string[][] = [];
  const runner: ToolRunner = {
    async run(file, args): Promise<CommandResult> {
      calls.push([file, ...args]);
      const ok = (stdout = ""): CommandResult => ({
        ok: true,
        exitCode: 0,
        stdout,
        stderr: "",
        timedOut: false,
      });
      const fail = (): CommandResult => ({
        ok: false,
        exitCode: 1,
        stdout: "",
        stderr: "not found",
        timedOut: false,
      });
      if (args[0] === "query") {
        return data === null
          ? fail()
          : ok(
              `\r\nHKEY_CURRENT_USER\\Software\\...\\Run\r\n    ${VALUE_NAME}    REG_SZ    ${data}\r\n`,
            );
      }
      if (args[0] === "add") {
        if (keepWrites) data = args[args.indexOf("/d") + 1];
        return ok();
      }
      if (args[0] === "delete") {
        if (data === null) return fail();
        if (keepWrites) data = null;
        return ok();
      }
      return fail();
    },
  };
  return { runner, calls, value: () => data };
}

const FOLDER = "C:\\Code\\Web_GithubSanctum";
const deps = (runner: ToolRunner) => ({ runner, cwd: FOLDER, supported: true });

describe("startCommand", () => {
  it("is the hidden PowerShell start script, with the flag only when asked", () => {
    expect(startCommand(FOLDER, false)).toBe(
      'powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "C:\\Code\\Web_GithubSanctum\\scripts\\windows\\start-background.ps1"',
    );
    expect(startCommand(FOLDER, true)).toBe(
      `${startCommand(FOLDER, false)} -OpenBrowser`,
    );
  });

  it("refuses a folder with a quote or a control character", () => {
    expect(() => startCommand('C:\\a"b', false)).toThrow(RangeError);
    expect(() => startCommand("C:\\a\nb", false)).toThrow(RangeError);
    expect(() => startCommand("C:\\a\u0000b", true)).toThrow(RangeError);
  });
});

describe("getAutostart", () => {
  it("reads the two expected commands and nothing else as ours", async () => {
    const off = fakeRegistry(null);
    expect(await getAutostart(deps(off.runner))).toEqual({
      enabled: false,
      openBrowser: false,
    });

    const on = fakeRegistry(startCommand(FOLDER, false));
    expect(await getAutostart(deps(on.runner))).toEqual({
      enabled: true,
      openBrowser: false,
    });

    const browser = fakeRegistry(startCommand(FOLDER, true));
    expect(await getAutostart(deps(browser.runner))).toEqual({
      enabled: true,
      openBrowser: true,
    });

    const other = fakeRegistry("notepad.exe");
    expect(await getAutostart(deps(other.runner))).toEqual({
      enabled: false,
      openBrowser: false,
    });
  });

  it("queries exactly the Run key and value", async () => {
    const reg = fakeRegistry(null);
    await getAutostart(deps(reg.runner));
    expect(reg.calls).toEqual([
      ["reg", "query", RUN_KEY, "/v", "GithubSanctum"],
    ]);
  });

  it("reports unsupported off Windows and under SANCTUM_BACKGROUND=off, running nothing", async () => {
    const reg = fakeRegistry(null);
    expect(
      await getAutostart({ runner: reg.runner, cwd: FOLDER, supported: false }),
    ).toBe("unsupported");
    expect(reg.calls).toEqual([]);
  });
});

describe("setAutostart", () => {
  it("writes the command, reads it back and reports the status", async () => {
    const reg = fakeRegistry(null);
    const result = await setAutostart(true, false, deps(reg.runner));
    expect(result).toEqual({
      ok: true,
      status: { enabled: true, openBrowser: false },
    });
    expect(reg.calls[0]).toEqual([
      "reg",
      "add",
      RUN_KEY,
      "/v",
      "GithubSanctum",
      "/t",
      "REG_SZ",
      "/d",
      startCommand(FOLDER, false),
      "/f",
    ]);
    expect(reg.calls[1][1]).toBe("query");
  });

  it("rewrites the value with the open-browser flag and back", async () => {
    const reg = fakeRegistry(startCommand(FOLDER, false));
    await setAutostart(true, true, deps(reg.runner));
    expect(reg.value()).toBe(startCommand(FOLDER, true));
    await setAutostart(true, false, deps(reg.runner));
    expect(reg.value()).toBe(startCommand(FOLDER, false));
  });

  it("deletes the value, and turning it off while already off is still success", async () => {
    const reg = fakeRegistry(startCommand(FOLDER, true));
    const off = await setAutostart(false, true, deps(reg.runner));
    expect(off).toEqual({
      ok: true,
      status: { enabled: false, openBrowser: false },
    });
    expect(reg.calls[0]).toEqual([
      "reg",
      "delete",
      RUN_KEY,
      "/v",
      "GithubSanctum",
      "/f",
    ]);
    expect((await setAutostart(false, false, deps(reg.runner))).ok).toBe(true);
  });

  it("does not claim success when the readback differs", async () => {
    const reg = fakeRegistry(null, false);
    const result = await setAutostart(true, false, deps(reg.runner));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/did not keep/);
  });

  it("does not register a folder it cannot quote", async () => {
    const reg = fakeRegistry(null);
    const result = await setAutostart(true, false, {
      runner: reg.runner,
      cwd: 'C:\\bad"folder',
      supported: true,
    });
    expect(result.ok).toBe(false);
    expect(reg.calls).toEqual([]);
  });

  it("registers the installed program in the desktop app, without its window unless asked", async () => {
    installBridge({ exePath: "C:\\My Apps\\GithubSanctum.exe" });
    try {
      const reg = fakeRegistry(null);
      expect((await setAutostart(true, false, deps(reg.runner))).ok).toBe(true);
      expect(reg.value()).toBe('"C:\\My Apps\\GithubSanctum.exe" --background');
      expect((await setAutostart(true, true, deps(reg.runner))).ok).toBe(true);
      expect(reg.value()).toBe('"C:\\My Apps\\GithubSanctum.exe"');
      expect(await getAutostart(deps(reg.runner))).toEqual({
        enabled: true,
        openBrowser: true,
      });
    } finally {
      removeBridge();
    }
  });

  it("does nothing where it is unsupported", async () => {
    const reg = fakeRegistry(null);
    const result = await setAutostart(true, false, {
      runner: reg.runner,
      cwd: FOLDER,
      supported: false,
    });
    expect(result.ok).toBe(false);
    expect(reg.calls).toEqual([]);
  });
});

describe("parseQuery", () => {
  it("takes the data of the value and nothing else", () => {
    expect(
      parseQuery('HKEY\r\n    GithubSanctum    REG_SZ    a b "c"\r\n'),
    ).toBe('a b "c"');
    expect(
      parseQuery(
        "ERROR: The system was unable to find the specified registry key",
      ),
    ).toBeNull();
  });
});
