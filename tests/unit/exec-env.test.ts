import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  childEnv,
  fixtureRunner,
  processRunner,
  runCommand,
} from "@/server/exec";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("childEnv (constitution XIII: the app never passes a token to a CLI)", () => {
  it("removes every token variable, in any case, and keeps the rest", () => {
    const env = childEnv({
      PATH: "p",
      GITHUB_TOKEN: "a",
      gh_token: "b",
      GITHUB_ENTERPRISE_TOKEN: "c",
      HOME: "h",
    });
    expect(Object.keys(env).map((k) => k.toUpperCase())).not.toEqual(
      expect.arrayContaining(["GITHUB_TOKEN"]),
    );
    expect(env).toMatchObject({ PATH: "p", HOME: "h" });
    expect(JSON.stringify(env)).not.toMatch(/"a"|"b"|"c"/);
  });

  it("also removes the Jira and Zephyr values and the two Jira aliases, in any case (feature 011)", () => {
    const names = [
      "JIRA_BASE_URL",
      "JIRA_EMAIL",
      "EMAIL",
      "JIRA_API_TOKEN",
      "API_TOKEN",
      "ZEPHYR_ACCESS_KEY",
      "ZEPHYR_SECRET_KEY",
      "ZEPHYR_BASE_URL",
    ];
    for (const name of names) {
      for (const spelled of [name, name.toLowerCase()]) {
        const env = childEnv({ PATH: "p", [spelled]: "secret-value" });
        expect(Object.keys(env).map((k) => k.toUpperCase())).not.toContain(
          name,
        );
        expect(JSON.stringify(env)).not.toContain("secret-value");
        expect(env.PATH).toBe("p");
      }
    }
  });

  it("also removes the Copilot token and bring-your-own-key variables (feature 005)", () => {
    const names = [
      "GITHUB_TOKEN",
      "GH_TOKEN",
      "GITHUB_ENTERPRISE_TOKEN",
      "COPILOT_GITHUB_TOKEN",
      "COPILOT_PROVIDER_API_KEY",
      "COPILOT_PROVIDER_BEARER_TOKEN",
    ];
    const input: Record<string, string> = { PATH: "p" };
    for (const name of names) {
      input[name] = "secret-upper";
      input[name.toLowerCase()] = "secret-lower";
    }
    const env = childEnv(input);
    for (const name of names) {
      expect(env[name]).toBeUndefined();
      expect(env[name.toLowerCase()]).toBeUndefined();
    }
    expect(JSON.stringify(env)).not.toMatch(/secret-/);
    expect(env.PATH).toBe("p");
  });

  it("turns terminal prompts off", () => {
    const env = childEnv({});
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
    expect(env.GCM_INTERACTIVE).toBe("never");
  });
});

describe("processRunner", () => {
  it("does not hand the token to the child process", async () => {
    vi.stubEnv("GITHUB_TOKEN", "ghp_" + "t".repeat(36));
    const result = await processRunner.run(
      process.execPath,
      ["-e", "console.log(process.env.GITHUB_TOKEN ?? 'absent')"],
      { timeoutMs: 10_000 },
    );
    expect(result.ok).toBe(true);
    expect(result.stdout).toBe("absent");
  });

  it("reports a missing program and a timeout without throwing", async () => {
    const missing = await processRunner.run("definitely-not-a-program", [], {
      timeoutMs: 5_000,
    });
    expect(missing.ok).toBe(false);
    expect(missing.exitCode).toBeNull();

    const slow = await processRunner.run(
      process.execPath,
      ["-e", "setTimeout(() => {}, 5000)"],
      { timeoutMs: 200 },
    );
    expect(slow.ok).toBe(false);
    expect(slow.timedOut).toBe(true);
  });

  it("returns a non-zero exit code", async () => {
    const result = await processRunner.run(
      process.execPath,
      ["-e", "process.exit(3)"],
      { timeoutMs: 10_000 },
    );
    expect(result).toMatchObject({ ok: false, exitCode: 3 });
  });
});

describe("fixtureRunner", () => {
  it("answers from the canned file, longest command line first", async () => {
    const dir = mkdtempSync(join(tmpdir(), "tools-"));
    const path = join(dir, "tools.json");
    writeFileSync(
      path,
      JSON.stringify({
        gh: { exitCode: 1 },
        "gh auth status": { stdout: "Logged in" },
      }),
    );
    try {
      const runner = fixtureRunner(path);
      const ok = await runner.run("gh", ["auth", "status"], { timeoutMs: 1 });
      expect(ok).toMatchObject({ ok: true, stdout: "Logged in" });
      const other = await runner.run("gh", ["pr", "list"], { timeoutMs: 1 });
      expect(other.ok).toBe(false);
      const unknown = await runner.run("copilot", ["--version"], {
        timeoutMs: 1,
      });
      expect(unknown).toMatchObject({ ok: false, exitCode: null });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("treats an unreadable file as nothing installed", async () => {
    const result = await runCommand(
      "gh",
      [],
      { timeoutMs: 1 },
      fixtureRunner("missing.json"),
    );
    expect(result.ok).toBe(false);
  });
});
