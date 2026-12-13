import { describe, expect, it } from "vitest";
import {
  hasCredentialHelper,
  originFromGitConfig,
  parseCopilotLogin,
  parseCopilotVersion,
  parseOriginUrl,
  stripLineComments,
} from "@/lib/connections/tools";
import { copilotText, gitText } from "@/lib/connections/tool-status";
import { checkCopilot } from "@/server/connections/copilot";
import { checkGit } from "@/server/connections/git";
import type { CommandResult, ToolRunner } from "@/server/exec";

type Canned = Record<string, Partial<CommandResult> & { exitCode?: number }>;

// A runner that answers by command line prefix and records what it was asked.
function runner(table: Canned) {
  const calls: { line: string; timeoutMs: number }[] = [];
  const stub: ToolRunner = {
    async run(file, args, options) {
      const line = [file, ...args].join(" ");
      calls.push({ line, timeoutMs: options.timeoutMs });
      const key = Object.keys(table)
        .filter((k) => line.startsWith(k))
        .sort((a, b) => b.length - a.length)[0];
      if (key === undefined) {
        return {
          ok: false,
          exitCode: null,
          stdout: "",
          stderr: "not found",
          timedOut: false,
        };
      }
      const canned = table[key];
      const exitCode = canned.exitCode ?? 0;
      return {
        ok: exitCode === 0,
        exitCode,
        stdout: canned.stdout ?? "",
        stderr: "",
        timedOut: false,
      };
    },
  };
  return { stub, calls };
}

const GOOD: Canned = {
  "git --version": { stdout: "git version 2.50.0" },
  "git config --get-all credential.helper": {
    stdout: "!gh auth git-credential",
  },
  "gh auth status": { stdout: "Logged in" },
  "git ls-remote": { stdout: "abc\tHEAD" },
};

describe("Git row", () => {
  const repo = { owner: "Acme", name: "Web" };

  it("is Ready when the sign-in exists and a repository can be read", async () => {
    const { stub, calls } = runner(GOOD);
    expect(await checkGit(repo, stub)).toBe("ready");
    const read = calls.find((c) => c.line.startsWith("git ls-remote"))!;
    expect(read.line).toBe(
      "git ls-remote --exit-code https://github.com/acme/web.git HEAD",
    );
    expect(read.timeoutMs).toBe(10_000);
  });

  it("is Ready, read access not verified, when the inbox has no repository yet", async () => {
    const { stub, calls } = runner(GOOD);
    expect(await checkGit(null, stub)).toBe("ready_unverified");
    expect(calls.some((c) => c.line.startsWith("git ls-remote"))).toBe(false);
  });

  it("says git was not found", async () => {
    expect(await checkGit(repo, runner({}).stub)).toBe("git_not_found");
  });

  it("says gh is not signed in when there is neither a sign-in nor a credential helper", async () => {
    const { stub } = runner({
      "git --version": { stdout: "git version 2" },
      "git config --get-all credential.helper": { exitCode: 1 },
      "gh auth status": { exitCode: 1 },
    });
    expect(await checkGit(repo, stub)).toBe("gh_not_signed_in");
  });

  it("accepts another credential helper when gh is not installed", async () => {
    const { stub } = runner({
      "git --version": { stdout: "git version 2" },
      "git config --get-all credential.helper": { stdout: "manager" },
      "git ls-remote": { stdout: "abc\tHEAD" },
    });
    expect(await checkGit(repo, stub)).toBe("ready");
  });

  it("reports a failed read", async () => {
    const { stub } = runner({ ...GOOD, "git ls-remote": { exitCode: 128 } });
    expect(await checkGit(repo, stub)).toBe("read_failed");
  });

  it("never builds a URL from an owner or name that does not validate", async () => {
    const { stub, calls } = runner(GOOD);
    expect(await checkGit({ owner: "a b", name: "x;rm -rf" }, stub)).toBe(
      "ready_unverified",
    );
    expect(calls.some((c) => c.line.startsWith("git ls-remote"))).toBe(false);
  });

  it("has fixed words for every status", () => {
    expect(
      (
        [
          "ready",
          "ready_unverified",
          "gh_not_signed_in",
          "git_not_found",
          "read_failed",
        ] as const
      ).map((s) => gitText(s).word),
    ).toEqual([
      "Ready",
      "Ready, read access not verified",
      "gh not signed in",
      "git not found",
      "Read access failed",
    ]);
  });
});

describe("Copilot CLI row", () => {
  it("parses the version from the CLI output", () => {
    expect(parseCopilotVersion("GitHub Copilot CLI 1.0.121.")).toBe("1.0.121");
    expect(parseCopilotVersion("no digits here")).toBeNull();
  });

  const config = `// User settings belong in settings.json.\n// This file is managed automatically.\n{\n  "loggedInUsers": [{ "host": "https://github.com", "login": "alex-rivera" }],\n  "other": { "secret": "never read" }\n}`;

  it("reads the login from a config with comment lines", () => {
    expect(stripLineComments(config).trimStart().startsWith("{")).toBe(true);
    expect(parseCopilotLogin(config)).toBe("alex-rivera");
  });

  it("never claims a sign-in from a missing or malformed config", () => {
    expect(parseCopilotLogin("")).toBeNull();
    expect(parseCopilotLogin("not json")).toBeNull();
    expect(parseCopilotLogin("{}")).toBeNull();
    expect(parseCopilotLogin('{"loggedInUsers": "x"}')).toBeNull();
    expect(
      parseCopilotLogin('{"loggedInUsers": [{"login": "bad login!"}]}'),
    ).toBeNull();
  });

  it("is Not installed when the command fails or prints no version", async () => {
    expect(await checkCopilot(runner({}).stub)).toEqual({
      kind: "not_installed",
    });
    expect(
      await checkCopilot(
        runner({ "copilot --version": { stdout: "oops" } }).stub,
      ),
    ).toEqual({ kind: "not_installed" });
  });

  it("is installed with the version, and the login only when the config names one", async () => {
    const { stub, calls } = runner({
      "copilot --version": { stdout: "GitHub Copilot CLI 1.0.121." },
    });
    const status = await checkCopilot(stub);
    expect(status).toMatchObject({ kind: "installed", version: "1.0.121" });
    expect(calls).toHaveLength(1);
    expect(
      copilotText({ kind: "installed", version: "1.0.121", login: null })
        .detail,
    ).toMatch(/^Sign-in not verified/);
    expect(
      copilotText({ kind: "installed", version: "1.0.121", login: "alex" })
        .detail,
    ).toBe("Signed in as alex.");
  });

  it("words the resolved path and a too old version (feature 006)", () => {
    expect(
      copilotText({
        kind: "installed",
        version: "1.0.125",
        login: "alex",
        path: "C:/tools/copilot.exe",
      }).detail,
    ).toBe("Signed in as alex. Started from C:/tools/copilot.exe.");
    expect(copilotText({ kind: "too_old", version: "1.0.100" })).toMatchObject({
      word: "Too old (1.0.100)",
      tone: "attention",
    });
    expect(copilotText({ kind: "too_old", version: null }).word).toBe(
      "Too old",
    );
  });
});

describe("helpers", () => {
  it("detects a credential helper", () => {
    expect(hasCredentialHelper("manager\n")).toBe(true);
    expect(hasCredentialHelper("  \n")).toBe(false);
  });

  it("parses GitHub remotes and rejects the rest", () => {
    expect(parseOriginUrl("https://github.com/Acme/Web.git")).toBe("acme/web");
    expect(parseOriginUrl("git@github.com:Acme/Web")).toBe("acme/web");
    expect(parseOriginUrl("https://github.com/acme/web/")).toBe("acme/web");
    expect(parseOriginUrl("https://gitlab.com/acme/web.git")).toBeNull();
    expect(parseOriginUrl("not a url")).toBeNull();
  });

  it("finds the origin url in a .git/config", () => {
    const text = `[core]\n\tbare = false\n[remote "upstream"]\n\turl = https://github.com/x/y.git\n[remote "origin"]\n\turl = git@github.com:Acme/Web.git\n`;
    expect(originFromGitConfig(text)).toBe("acme/web");
    expect(originFromGitConfig("[core]\n\tbare = false\n")).toBeNull();
  });
});
