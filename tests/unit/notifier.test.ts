import { afterEach, describe, expect, it, vi } from "vitest";
import {
  desktopNotifier,
  encodeCommand,
  escapeXml,
  getNotifier,
  noopNotifier,
  notifyCounts,
  powershellNotifier,
  sendTestToast,
  toastLines,
  toastScript,
} from "@/server/notifier";
import type { CommandResult, ToolRunner } from "@/server/exec";
import { installBridge, removeBridge } from "../support/desktop-bridge";

afterEach(() => {
  removeBridge();
  vi.unstubAllEnvs();
});

const okResult: CommandResult = {
  ok: true,
  exitCode: 0,
  stdout: "",
  stderr: "",
  timedOut: false,
};

function recordingRunner(result: CommandResult = okResult) {
  const calls: { file: string; args: string[]; timeoutMs: number }[] = [];
  const runner: ToolRunner = {
    async run(file, args, options) {
      calls.push({ file, args, timeoutMs: options.timeoutMs });
      return result;
    },
  };
  return { runner, calls };
}

describe("toastLines", () => {
  it("builds lines from integers and fixed words and omits zero counts", () => {
    expect(
      toastLines({ reviewRequests: 2, newComments: 3, newReviews: 1 }),
    ).toEqual([
      "2 review requests",
      "3 new comments on your PRs",
      "1 new review on your PRs",
    ]);
    expect(
      toastLines({ reviewRequests: 0, newComments: 1, newReviews: 0 }),
    ).toEqual(["1 new comment on your PRs"]);
    expect(
      toastLines({ reviewRequests: 1, newComments: 0, newReviews: 0 }),
    ).toEqual(["1 review request"]);
  });

  it("only ever contains digits, letters and spaces", () => {
    for (const line of toastLines({
      reviewRequests: 12,
      newComments: 340,
      newReviews: 5,
    })) {
      expect(line).toMatch(/^[0-9A-Za-z ]+$/);
    }
  });
});

describe("toastScript", () => {
  it("escapes the XML special characters in the strings it is given", () => {
    expect(escapeXml(`<a href="x">&'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;&amp;&apos;&lt;/a&gt;",
    );
    const script = toastScript(`T"<`, [`L'&`], "http://127.0.0.1:3000/");
    expect(script).toContain("<text>T&quot;&lt;</text>");
    expect(script).toContain("<text>L&apos;&amp;</text>");
    // Nothing can end the PowerShell string early: the only quotes left are the fixed ones.
    const loadXml = script
      .split("\n")
      .find((l) => l.startsWith("$xml.LoadXml"))!;
    expect(loadXml.match(/'/g)).toHaveLength(2);
  });

  it("sets the protocol activation and the launch address", () => {
    const script = toastScript(
      "GithubSanctum",
      ["x"],
      "http://127.0.0.1:3000/",
    );
    expect(script).toContain(
      'activationType="protocol" launch="http://127.0.0.1:3000/"',
    );
  });
});

describe("powershellNotifier", () => {
  it("runs the fixed script through an encoded command with a 10 second limit", async () => {
    const { runner, calls } = recordingRunner();
    const result = await powershellNotifier(runner).show(
      "GithubSanctum",
      ["2 review requests"],
      "http://127.0.0.1:3000/",
    );
    expect(result).toBe("shown");
    expect(calls).toHaveLength(1);
    expect(calls[0].file).toBe("powershell.exe");
    expect(calls[0].timeoutMs).toBe(10_000);
    expect(calls[0].args.slice(0, 3)).toEqual([
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
    ]);
    expect(calls[0].args[3]).toBe(
      encodeCommand(
        toastScript(
          "GithubSanctum",
          ["2 review requests"],
          "http://127.0.0.1:3000/",
        ),
      ),
    );
    expect(
      Buffer.from(calls[0].args[3], "base64").toString("utf16le"),
    ).toContain("2 review requests");
  });

  it("reports a failed command as failed", async () => {
    const { runner } = recordingRunner({ ...okResult, ok: false, exitCode: 1 });
    expect(
      await powershellNotifier(runner).show("t", [], "http://127.0.0.1:3000/"),
    ).toBe("failed");
  });
});

describe("in the desktop app", () => {
  it("asks the shell, with counts and fixed words only", async () => {
    const shell = installBridge();
    const result = notifyCounts(
      { reviewRequests: 2, newComments: 0, newReviews: 1 },
      desktopNotifier,
    );
    expect(shell.sent).toEqual([
      {
        type: "notify",
        id: expect.any(String),
        title: "GithubSanctum",
        lines: ["2 review requests", "1 new review on your PRs"],
      },
    ]);
    shell.reply(shell.sent[0], "shown");
    expect(await result).toBe("shown");
  });

  it("is failed, not an error, when the shell is not there", async () => {
    expect(await sendTestToast(desktopNotifier)).toBe("failed");
  });

  it.runIf(process.platform === "win32")("is the one that is used", () => {
    vi.stubEnv("SANCTUM_BACKGROUND", "");
    installBridge();
    expect(getNotifier()).toBe(desktopNotifier);
  });
});

describe("which notifier is used", () => {
  it("is the no-op notifier under SANCTUM_BACKGROUND=off and shows nothing", async () => {
    vi.stubEnv("SANCTUM_BACKGROUND", "off");
    expect(getNotifier()).toBe(noopNotifier);
    expect(await noopNotifier.show("t", [], "http://127.0.0.1:3000/")).toBe(
      "failed",
    );
  });

  it("builds the link from SANCTUM_URL and the test text from fixed words", async () => {
    vi.stubEnv("SANCTUM_URL", "http://127.0.0.1:4000");
    const shown: { title: string; lines: string[]; url: string }[] = [];
    const spy = {
      async show(title: string, lines: string[], url: string) {
        shown.push({ title, lines, url });
        return "shown" as const;
      },
    };
    await notifyCounts(
      { reviewRequests: 1, newComments: 0, newReviews: 0 },
      spy,
    );
    await sendTestToast(spy);
    expect(shown).toEqual([
      {
        title: "GithubSanctum",
        lines: ["1 review request"],
        url: "http://127.0.0.1:4000/",
      },
      {
        title: "GithubSanctum",
        lines: ["Test notification"],
        url: "http://127.0.0.1:4000/",
      },
    ]);
  });
});
