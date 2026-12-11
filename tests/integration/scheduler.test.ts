import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createBackgroundLock } from "@/server/background/lock";
import { createScheduler, tick } from "@/server/background/scheduler";
import { getDb } from "@/server/db/client";
import { fetchRuns } from "@/server/db/schema";
import { GithubError } from "@/server/github";
import type { GithubClient } from "@/server/github";
import type { FetchDeps } from "@/server/inbox/fetch-run";
import { updateSettings } from "@/server/settings/store";

// The scheduler of contracts/background-service.md with a fake clock and stub GitHub operations.
// Times are built from local components, so the tests do not depend on the machine's time zone.

const db = getDb();
const CLIENT = {} as GithubClient;
const local = (day: number, h: number, min = 0) =>
  new Date(2026, 11, day, h, min, 0, 0);

let clock = local(10, 6, 1);
let calls = 0;
let failing = false;

function fetchDeps(token = true): FetchDeps {
  return {
    getClient: () => (token ? CLIENT : null),
    now: () => clock,
    deadlineMs: 5_000,
    notifier: {
      async show() {
        return "shown";
      },
    },
    ops: {
      getViewer: async () => {
        calls += 1;
        if (failing) throw new GithubError("network");
        return {
          login: "octo-dev",
          scopes: ["repo", "read:org"],
          tokenKind: "classic",
        };
      },
      listAccessibleRepositories: async () => ({
        repositories: [],
        ssoOrganizations: [],
      }),
      fetchInboxPullRequests: async () => ({
        mine: [],
        review: [],
        ssoOrganizations: [],
        capped: false,
        partial: [],
      }),
    },
  };
}

const runs = () => db.select().from(fetchRuns).orderBy(fetchRuns.id);

beforeEach(async () => {
  clock = local(10, 6, 1);
  calls = 0;
  failing = false;
  await db.execute(sql`delete from fetch_runs`);
  await db.execute(sql`delete from pull_requests`);
  await db.execute(sql`delete from known_repositories`);
  await db.execute(sql`delete from scope_rules`);
  await db.execute(sql`delete from settings`);
  await updateSettings({ fetchTime: "06:00" });
});

afterAll(async () => {
  await db.execute(sql`delete from fetch_runs`);
  await db.execute(sql`delete from known_repositories`);
  await db.execute(sql`delete from settings`);
  await db.$client.end();
});

const heartbeat = () =>
  tick({ now: () => clock, fetchDeps: () => fetchDeps() });

describe("the heartbeat", () => {
  it("runs a scheduled fetch when the fetch time has just passed", async () => {
    expect(await heartbeat()).toBe("ran");
    const [run] = await runs();
    expect(run).toMatchObject({ trigger: "scheduled", status: "success" });
    expect(run.scheduledFor).toEqual(local(10, 6));
  });

  it("does nothing once that instant has a good fetch", async () => {
    await heartbeat();
    clock = local(10, 12);
    expect(await heartbeat()).toBe("not_due");
    expect(await runs()).toHaveLength(1);
    expect(calls).toBe(1);
  });

  it("runs one catch-up after several missed days", async () => {
    clock = local(5, 6, 1);
    await heartbeat();
    clock = local(10, 10);
    expect(await heartbeat()).toBe("ran");
    expect(await heartbeat()).toBe("not_due");
    const all = await runs();
    expect(all.map((r) => r.trigger)).toEqual(["scheduled", "catch_up"]);
    expect(all[1].scheduledFor).toEqual(local(10, 6));
  });

  it("does not repeat an instant after a failed run, and tries again at the next one", async () => {
    failing = true;
    expect(await heartbeat()).toBe("ran");
    expect((await runs())[0].status).toBe("failed");

    clock = local(10, 6, 30);
    expect(await heartbeat()).toBe("not_due");
    clock = local(10, 23);
    expect(await heartbeat()).toBe("not_due");
    expect(calls).toBe(1);

    failing = false;
    clock = local(11, 6, 2);
    expect(await heartbeat()).toBe("ran");
    expect(calls).toBe(2);
  });

  it("runs nothing without a token", async () => {
    const result = await tick({
      now: () => clock,
      fetchDeps: () => fetchDeps(false),
    });
    expect(result).toBe("no_token");
    expect(await runs()).toHaveLength(0);
  });

  it("does not repeat an instant after a restart: the record is in the database", async () => {
    await heartbeat();
    const restarted = createScheduler({
      now: () => clock,
      lock: createBackgroundLock(),
      fetchDeps: () => fetchDeps(),
    });
    await restarted.beat();
    await restarted.stop();
    expect(await runs()).toHaveLength(1);
  });

  it("fails a run stuck as running for over ten minutes", async () => {
    await db.insert(fetchRuns).values({
      trigger: "manual",
      startedAt: new Date(clock.getTime() - 11 * 60 * 1000),
      status: "running",
    });
    await heartbeat();
    const [stuck] = await runs();
    expect(stuck).toMatchObject({ status: "failed", errorCode: "unknown" });
  });
});

describe("the advisory lock", () => {
  it("keeps a second copy from scheduling while the first holds the lock", async () => {
    const holder = createBackgroundLock();
    expect(await holder.tryAcquire()).toBe(true);
    const second = createScheduler({
      now: () => clock,
      lock: createBackgroundLock(),
      fetchDeps: () => fetchDeps(),
    });
    await second.beat();
    expect(await runs()).toHaveLength(0);
    expect(calls).toBe(0);
    await second.stop();

    await holder.release();
    const third = createScheduler({
      now: () => clock,
      lock: createBackgroundLock(),
      fetchDeps: () => fetchDeps(),
    });
    await third.beat();
    expect(await runs()).toHaveLength(1);
    await third.stop();
  });
});
