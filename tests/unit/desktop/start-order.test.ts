import { describe, expect, it } from "vitest";
import { startApp, StartError, type StartSteps } from "../../../desktop/start";

const ORDER = [
  "dataFolder",
  "restrictAccess",
  "readKeys",
  "stopLeftoverDatabase",
  "startDatabase",
  "startServer",
  "openWindow",
] as const;

function fakes(failAt?: string, error: Error = new Error("inner detail")) {
  const calls: string[] = [];
  const step =
    <T>(name: string, value: T) =>
    async () => {
      calls.push(name);
      if (name === failAt) throw error;
      return value;
    };
  const shown: string[] = [];
  const steps: StartSteps = {
    dataFolder: step<string | undefined>("dataFolder", "D:\\data"),
    restrictAccess: step("restrictAccess", undefined),
    readKeys: step("readKeys", undefined),
    stopLeftoverDatabase: step("stopLeftoverDatabase", undefined),
    startDatabase: step("startDatabase", "postgres://x"),
    startServer: step("startServer", "http://127.0.0.1:1"),
    openWindow: step("openWindow", undefined),
    stop: step("stop", undefined),
    showError: async (sentence) => void shown.push(sentence),
  };
  return { steps, calls, shown };
}

describe("startApp", () => {
  it("follows the order of the contract", async () => {
    const { steps, calls, shown } = fakes();
    expect(await startApp(steps)).toBe(true);
    expect(calls).toEqual(ORDER);
    expect(shown).toEqual([]);
  });

  it.each(ORDER.map((name, i) => [name, i] as const))(
    "stops everything and says so once when %s fails",
    async (name, i) => {
      const { steps, calls, shown } = fakes(name);
      expect(await startApp(steps)).toBe(false);
      expect(calls).toEqual([...ORDER.slice(0, i + 1), "stop"]);
      expect(shown).toEqual(["GithubSanctum could not start."]);
    },
  );

  it("shows the sentence of an error made for the user", async () => {
    const { steps, shown } = fakes("startDatabase", new StartError("Do this."));
    await startApp(steps);
    expect(shown).toEqual(["Do this."]);
  });

  it("starts nothing when the user quits instead of naming a folder", async () => {
    const { steps, calls, shown } = fakes();
    steps.dataFolder = async () => undefined;
    expect(await startApp(steps)).toBe(false);
    expect(calls).toEqual([]);
    expect(shown).toEqual([]);
  });
});
