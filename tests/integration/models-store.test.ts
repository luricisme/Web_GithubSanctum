import { sql } from "drizzle-orm";
import { afterAll, beforeEach, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import {
  loadModelSettings,
  saveChoices,
  storeList,
} from "@/server/models/store";

const db = getDb();
const model = (id: string, enabled = true) => ({
  id,
  name: id,
  description: null,
  usage: "1x",
  enabled,
  isDefault: false,
});

beforeEach(async () => {
  await db.execute(sql`delete from model_settings`);
});
afterAll(async () => {
  await db.execute(sql`delete from model_settings`);
  await db.$client.end();
});

it("creates the single row on first load: nothing ticked, no defaults, no list", async () => {
  expect(await loadModelSettings()).toEqual({
    ticked: [],
    reviewDefault: null,
    resolveDefault: null,
    list: null,
    listedAt: null,
  });
  expect(await db.execute(sql`select 1 from model_settings`)).toHaveLength(1);
});

it("stores the list with its read time, and saves ticks and defaults that round trip", async () => {
  const at = new Date("2026-12-13T08:00:00.000Z");
  await storeList(
    {
      models: [model("a"), model("b"), model("c", false)],
      currentModelId: "a",
      skipped: 1,
    },
    at,
  );
  const first = await loadModelSettings();
  expect(first.listedAt).toBe(at.toISOString());
  expect(first.list?.models.map((m) => m.id)).toEqual(["a", "b", "c"]);
  expect(first.list?.skipped).toBe(1);

  expect(
    await saveChoices({
      ticked: ["a", "b"],
      reviewDefault: "a",
      resolveDefault: "b",
    }),
  ).toEqual({ ok: true });
  const saved = await loadModelSettings();
  expect(saved).toMatchObject({
    ticked: ["a", "b"],
    reviewDefault: "a",
    resolveDefault: "b",
  });
});

it("refuses a default outside the ticks, a model that is not offered or not enabled", async () => {
  await storeList({
    models: [model("a"), model("c", false)],
    currentModelId: null,
    skipped: 0,
  });
  expect(
    (
      await saveChoices({
        ticked: ["a"],
        reviewDefault: "b",
        resolveDefault: null,
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await saveChoices({
        ticked: ["gone"],
        reviewDefault: null,
        resolveDefault: null,
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await saveChoices({
        ticked: ["c"],
        reviewDefault: null,
        resolveDefault: null,
      })
    ).ok,
  ).toBe(false);
  expect((await loadModelSettings()).ticked).toEqual([]);
});

it("a model read changes only the list and its time, never the ticks or defaults", async () => {
  await storeList({
    models: [model("a"), model("b")],
    currentModelId: "a",
    skipped: 0,
  });
  await saveChoices({ ticked: ["a"], reviewDefault: "a", resolveDefault: "a" });
  await storeList({ models: [model("b")], currentModelId: "b", skipped: 0 });
  const view = await loadModelSettings();
  expect(view).toMatchObject({
    ticked: ["a"],
    reviewDefault: "a",
    resolveDefault: "a",
  });
  expect(view.list?.models.map((m) => m.id)).toEqual(["b"]);
});
