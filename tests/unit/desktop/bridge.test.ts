import { afterEach, describe, expect, it, vi } from "vitest";
import {
  answerBusy,
  databaseUrl,
  isDesktop,
  keys,
  saveKeys,
  send,
  session,
} from "@/lib/desktop/bridge";
import {
  clearFixtureDesktop,
  setFixtureDesktop,
} from "../../e2e/helpers/stack";
import { installBridge, removeBridge } from "../../support/desktop-bridge";

afterEach(() => {
  removeBridge();
  clearFixtureDesktop();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the bridge to the desktop shell", () => {
  it("is absent outside the desktop app", async () => {
    expect(isDesktop()).toBe(false);
    expect(keys()).toEqual({ version: 1 });
    expect(databaseUrl()).toBeUndefined();
    expect(session()).toBeUndefined();
    await expect(send({ type: "openDataFolder" })).rejects.toThrow(
      "Not in the desktop app",
    );
  });

  it("gives what the shell sent", () => {
    installBridge({ keys: { version: 1, github: { token: "fixture-key" } } });
    expect(isDesktop()).toBe(true);
    expect(keys().github?.token).toBe("fixture-key");
    expect(databaseUrl()).toBe("postgres://u:fixture-pass@127.0.0.1:5000/db");
    expect(session()).toBe("fixture-session");
  });

  it("refuses an init that does not fit, without repeating its values", () => {
    installBridge({ databaseUrl: "http://fixture-pass@127.0.0.1" });
    expect(() => isDesktop()).toThrow();
    try {
      isDesktop();
    } catch (error) {
      expect(String(error)).not.toContain("fixture-pass");
    }
  });

  it("tells the shell what is running when it asks before quitting", () => {
    const running = ["AI review of octo/world#7"];
    answerBusy(() => running); // outside the desktop app nobody asks
    const shell = installBridge();
    answerBusy(() => running);
    shell.deliver({ type: "busy?", id: "q1" });
    shell.deliver({ type: "reply", id: "q2", result: null });
    expect(shell.sent).toEqual([{ type: "busy", id: "q1", running }]);
  });

  it("pairs each answer with its question", async () => {
    const shell = installBridge();
    const first = send({ type: "notify", title: "A", lines: [] });
    const second = send({ type: "notify", title: "B", lines: ["1 new"] });
    shell.reply(shell.sent[1], "failed");
    shell.reply(shell.sent[0], "shown");
    expect(await first).toBe("shown");
    expect(await second).toBe("failed");
  });

  it("refuses a message to the shell that does not fit", async () => {
    const shell = installBridge();
    expect(() => send({ type: "format-disk" } as never)).toThrow();
    expect(shell.sent).toHaveLength(0);
  });

  it("ignores an unknown message and refuses an answer that does not fit", async () => {
    const shell = installBridge();
    const answer = send({ type: "notify", title: "A", lines: [] });
    shell.deliver({ type: "something else" });
    shell.deliver({ type: "reply", id: "not asked", result: "shown" });
    shell.reply(shell.sent[0], "maybe");
    await expect(answer).rejects.toThrow("Unreadable answer");
  });

  it("gives up after 10 seconds without an answer", async () => {
    vi.useFakeTimers();
    installBridge();
    const answer = expect(send({ type: "openDataFolder" })).rejects.toThrow(
      "did not answer",
    );
    await vi.advanceTimersByTimeAsync(10_000);
    await answer;
  });

  it("uses a new key only after the shell saved it", async () => {
    const shell = installBridge({
      keys: { version: 1, github: { token: "fixture-old" } },
    });
    const save = (token: string) =>
      saveKeys({ service: "github", value: { token } });

    const refused = save("fixture-new");
    expect(keys().github?.token).toBe("fixture-old");
    shell.reply(shell.sent[0], { ok: false, reason: "write_failed" });
    expect(await refused).toEqual({ ok: false, reason: "write_failed" });
    expect(keys().github?.token).toBe("fixture-old");

    const saved = save("fixture-new");
    shell.reply(shell.sent[1], { ok: true });
    await saved;
    expect(keys().github?.token).toBe("fixture-new");

    const removed = saveKeys({ service: "github", value: null });
    shell.reply(shell.sent[2], { ok: true });
    await removed;
    expect(keys()).toEqual({ version: 1 });
  });
});

describe("the simulated desktop app of the fixture stack", () => {
  it("keeps keys in memory, checks no session and starts again from a new file", async () => {
    vi.stubEnv("SANCTUM_BACKGROUND", "off");
    setFixtureDesktop();
    expect(isDesktop()).toBe(true);
    expect(session()).toBeUndefined();
    expect(
      await saveKeys({ service: "github", value: { token: "fixture-key" } }),
    ).toEqual({ ok: true });
    expect(keys().github?.token).toBe("fixture-key");
    await new Promise((done) => setTimeout(done, 20));
    setFixtureDesktop();
    expect(keys().github).toBeUndefined();
  });

  it("is ignored by an app that runs for real", () => {
    vi.stubEnv("SANCTUM_BACKGROUND", "");
    setFixtureDesktop();
    expect(isDesktop()).toBe(false);
  });
});
