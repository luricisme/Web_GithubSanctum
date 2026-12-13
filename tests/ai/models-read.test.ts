import { describe, expect, it } from "vitest";
import { err, fail, ok } from "@/lib/ai/failures";
import { singleFlight } from "@/server/models/read";

const list = { models: [], currentModelId: null, skipped: 0 };

describe("singleFlight", () => {
  it("runs the source once for callers that arrive while it runs", async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const source = async () => {
      calls += 1;
      await gate;
      return ok(list);
    };
    const first = singleFlight(source);
    const second = singleFlight(source);
    release();
    expect(await first).toEqual(ok(list));
    expect(await second).toEqual(ok(list));
    expect(calls).toBe(1);
  });

  it("allows a new read after the last one finished, also after a failure", async () => {
    let calls = 0;
    const failing = async () => {
      calls += 1;
      return err(fail("timeout", "x"));
    };
    expect((await singleFlight(failing)).ok).toBe(false);
    expect((await singleFlight(failing)).ok).toBe(false);
    expect(calls).toBe(2);
  });
});
