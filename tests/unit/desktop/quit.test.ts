import { describe, expect, it } from "vitest";
import { createStop, quitFromOutside } from "../../../desktop/quit";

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

describe("quitFromOutside (--quit)", () => {
  function fakes(lockAfter: number) {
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

  it("gives up after 60 seconds and touches nothing", async () => {
    const { steps, calls, waited } = fakes(Infinity);
    expect(await quitFromOutside(steps)).toBe(1);
    expect(waited()).toBe(60_000);
    expect(calls).not.toContain("leftover");
  });
});
