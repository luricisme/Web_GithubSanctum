import { describe, expect, it } from "vitest";
import { THEME_KEY, THEME_SCRIPT } from "@/lib/theme/script";

// Runs the very text the layout puts in <head>, against a fake document and storage, so the test
// covers what the browser runs (specs/008-design-refresh/contracts/theme-persistence.md).
function run(storage: { getItem: (key: string) => string | null }) {
  const documentElement = { dataset: {} as Record<string, string> };
  new Function("document", "localStorage", THEME_SCRIPT)(
    { documentElement },
    storage,
  );
  return documentElement.dataset;
}

describe("the theme script", () => {
  it("uses the documented storage key", () => {
    expect(THEME_KEY).toBe("gs-theme");
  });

  it.each(["dark", "light"])("applies a stored %s", (value) => {
    expect(run({ getItem: () => value }).theme).toBe(value);
  });

  it("asks for the documented key only", () => {
    const asked: string[] = [];
    run({
      getItem: (key) => {
        asked.push(key);
        return null;
      },
    });
    expect(asked).toEqual(["gs-theme"]);
  });

  it("sets nothing when nothing is stored", () => {
    expect(run({ getItem: () => null }).theme).toBeUndefined();
  });

  it.each(["blue", "", "DARK", "system"])(
    "sets nothing for the invalid value %j",
    (value) => {
      expect(run({ getItem: () => value }).theme).toBeUndefined();
    },
  );

  it("swallows a storage that throws and sets nothing", () => {
    const throwing = {
      getItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => run(throwing)).not.toThrow();
    expect(run(throwing).theme).toBeUndefined();
  });
});
