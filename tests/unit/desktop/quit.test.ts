import { describe, expect, it } from "vitest";
import { createQuit, createStop, quitFromOutside } from "../../../desktop/quit";

describe("createStop", () => {
  it("stops in order, once, whoever asks", async () => {
    const calls: string[] = [];
    const stop = createStop(
      [
        async () => {
          await new Promise((done) => setTimeout(done, 5));
          calls.push("server");
        },
        async () => void calls.push("database"),
      ],
      () => {},
    );
    await Promise.all([stop(), stop()]);
    await stop();
    expect(calls).toEqual(["server", "database"]);
  });

  it("still stops the database when the server's stop fails", async () => {
    const calls: string[] = [];
    const errors: unknown[] = [];
    await createStop(
      [
        () => Promise.reject(new Error("no")),
        async () => void calls.push("database"),
      ],
      (error) => errors.push(error),
    )();
    expect(calls).toEqual(["database"]);
    expect(errors).toHaveLength(1);
  });
});

describe("createQuit", () => {
  function fakes(running: string[], answers: boolean[] = []) {
    const calls: string[] = [];
    const quit = createQuit({
      started: async () => void calls.push("started"),
      running: async () => running,
      confirm: async (named) => {
        calls.push(`ask: ${named.join(", ")}`);
        return answers.shift() ?? false;
      },
      kept: () => void calls.push("kept"),
      stop: async () => void calls.push("stop"),
    });
    return { calls, quit };
  }

  it("asks nothing when nothing runs, and stops once however often it is asked", async () => {
    const { calls, quit } = fakes([]);
    await Promise.all([quit(), quit()]);
    await quit();
    expect(calls).toEqual(["started", "stop"]);
  });

  it("names what runs and stops nothing when the user keeps it; the next request asks again", async () => {
    const { calls, quit } = fakes(["AI review of a/b#1"], [false, true]);
    await Promise.all([quit(), quit()]); // --quit asks again while the question is open
    expect(calls).toEqual(["started", "ask: AI review of a/b#1", "kept"]);
    await quit();
    expect(calls.slice(3)).toEqual([
      "started",
      "ask: AI review of a/b#1",
      "stop",
    ]);
  });
});

describe("quitFromOutside (--quit)", () => {
  function fakes(lockAfter: number, keptAfter = Infinity) {
    const calls: string[] = [];
    let asked = 0;
    let waited = 0;
    return {
      calls,
      waited: () => waited,
      steps: {
        takeLock: () => {
          calls.push("ask");
          return asked++ >= lockAfter;
        },
        kept: () => asked >= keptAfter,
        stopLeftoverDatabase: async () => void calls.push("leftover"),
        pause: async (ms: number) => void (waited += ms),
      },
    };
  }

  it("has only a leftover database to stop when no copy is running", async () => {
    const { steps, calls, waited } = fakes(0);
    expect(await quitFromOutside(steps)).toBe(0);
    expect(calls).toEqual(["ask", "leftover"]);
    expect(waited()).toBe(0);
  });

  it("waits until the running copy has ended, then looks for a leftover", async () => {
    const { steps, calls } = fakes(3);
    expect(await quitFromOutside(steps)).toBe(0);
    expect(calls).toEqual(["ask", "ask", "ask", "ask", "leftover"]);
  });

  it("answers 1 at once when the user keeps the app running, and touches nothing", async () => {
    const { steps, calls } = fakes(Infinity, 2);
    expect(await quitFromOutside(steps)).toBe(1);
    expect(calls).toEqual(["ask", "ask"]);
  });

  it("gives up after 60 seconds and touches nothing", async () => {
    const { steps, calls, waited } = fakes(Infinity);
    expect(await quitFromOutside(steps)).toBe(1);
    expect(waited()).toBe(60_000);
    expect(calls).not.toContain("leftover");
  });
});
