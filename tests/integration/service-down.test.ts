import { afterEach, beforeEach, expect, it, vi } from "vitest";

// With DATABASE_URL missing, or pointing at nothing, the inbox shows the service-down state and
// nothing of the failure: no connection string, no error text, no stack (spec FR-023).

const original = process.env.DATABASE_URL;

beforeEach(() => {
  // getEnv() loads .env without overriding variables that are already set, so an empty value
  // stands in for "missing" and the database URL below for "unreachable".
  vi.resetModules();
});

afterEach(() => {
  if (original === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = original;
});

async function load() {
  const { loadInboxView } = await import("@/server/inbox/view");
  return loadInboxView();
}

function expectClean(view: Awaited<ReturnType<typeof load>>) {
  expect(view.state).toBe("service-down");
  expect(view.rows).toEqual([]);
  expect(view.links.schedule).toBe("/setup/schedule");
  const text = JSON.stringify(view);
  expect(text).not.toMatch(/postgres(ql)?:\/\//);
  expect(text).not.toMatch(/ECONNREFUSED|ENOTFOUND|password|\bat \S+ \(/i);
}

it("returns the service-down view when DATABASE_URL is not usable", async () => {
  process.env.DATABASE_URL = "not a url";
  expectClean(await load());
});

it("returns the service-down view when the database cannot be reached", async () => {
  process.env.DATABASE_URL = "postgres://nobody:secret@127.0.0.1:1/none";
  expectClean(await load());
});
