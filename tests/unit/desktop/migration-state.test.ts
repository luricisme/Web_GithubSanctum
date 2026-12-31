import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  backUp,
  bringUpToDate,
  compareMigrations,
} from "../../../desktop/postgres";
import { StartError } from "../../../desktop/start";

// An update changes data only after a backup (feature 014, user story 4). The same with the real
// programs and two installers: scripts/desktop-smoke.ts.

function steps(failAt?: string) {
  const calls: string[] = [];
  const step = (name: string) => async () => {
    calls.push(name);
    if (name === failAt) throw new Error("no space left");
  };
  return {
    calls,
    all: {
      stop: step("stop"),
      backUp: step("backUp"),
      start: step("start"),
      migrate: step("migrate"),
    },
  };
}

describe("the migration state", () => {
  it.each([
    [[], [1, 2], "new", ["migrate"]],
    [[1, 2], [1, 2], "current", ["migrate"]],
    [[1, 2], [1, 2, 3], "older", ["stop", "backUp", "start", "migrate"]],
  ] as const)(
    "data %j and an app with %j: %s",
    async (applied, shipped, state, expected) => {
      expect(compareMigrations([...applied], [...shipped])).toBe(state);
      const { calls, all } = steps();
      await bringUpToDate(state, all);
      expect(calls).toEqual(expected);
    },
  );

  it("refuses data of a newer version and touches nothing", async () => {
    expect(compareMigrations([1, 2, 3], [1, 2])).toBe("newer");
    // A migration this app does not know, though its own are newer.
    expect(compareMigrations([1, 2], [1, 3])).toBe("newer");
    const { calls, all } = steps();
    await expect(bringUpToDate("newer", all)).rejects.toThrow(StartError);
    expect(calls).toEqual([]);
  });

  it("starts no migration when the backup fails, and says so", async () => {
    const { calls, all } = steps("backUp");
    await expect(bringUpToDate("older", all)).rejects.toMatchObject({
      message: expect.stringContaining("Your data was not changed."),
      cause: new Error("no space left"),
    });
    expect(calls).toEqual(["stop", "backUp"]);
  });
});

describe("a backup", () => {
  let data: string;
  const at = (day: number) => new Date(Date.UTC(2027, 0, day, 8));
  const nameOf = (day: number) => `2027-01-0${day}T08-00-00-000Z`;
  const backups = () => readdirSync(join(data, "backups")).sort();

  beforeEach(() => {
    data = mkdtempSync(join(tmpdir(), "sanctum-backup-"));
    mkdirSync(join(data, "pgdata", "base", "1"), { recursive: true });
    writeFileSync(join(data, "pgdata", "PG_VERSION"), "17\n");
    writeFileSync(join(data, "pgdata", "base", "1", "2601"), "rows");
  });
  afterEach(() => rmSync(data, { recursive: true, force: true }));

  it("is a whole copy named after its time", async () => {
    await backUp(data, at(1));
    expect(backups()).toEqual([nameOf(1)]);
    const copy = join(data, "backups", nameOf(1));
    expect(readFileSync(join(copy, "base", "1", "2601"), "utf8")).toBe("rows");
    expect(existsSync(join(data, "pgdata", "PG_VERSION"))).toBe(true);
  });

  it("removes the oldest when it is the sixth, and nothing of the user's", async () => {
    mkdirSync(join(data, "backups", "mine"), { recursive: true });
    for (const day of [1, 2, 3, 4, 5, 6]) await backUp(data, at(day));
    expect(backups()).toEqual([...[2, 3, 4, 5, 6].map(nameOf), "mine"]);
  });

  it("does not count a copy that was interrupted, and removes it", async () => {
    mkdirSync(join(data, "backups", `${nameOf(1)}.part`), { recursive: true });
    for (const day of [2, 3, 4, 5, 6]) await backUp(data, at(day));
    expect(backups()).toEqual([2, 3, 4, 5, 6].map(nameOf));
  });

  it("is not made of a database that still runs", async () => {
    writeFileSync(join(data, "pgdata", "postmaster.pid"), "1");
    await expect(backUp(data, at(1))).rejects.toThrow("still running");
    expect(existsSync(join(data, "backups"))).toBe(false);
  });
});
