import { expect, test, type Page } from "@playwright/test";
import { fixtureLog, resetStack } from "./helpers/stack";

// US3 scenarios 1 to 6 on F1 (lumen-works/billing-api#482, mine) and F2 (lumen-works/web-app#1207,
// awaiting my review): the thread panel, jump, and the local Done mark.

const F1 = "/pr/lumen-works/billing-api/482";
const F2 = "/pr/lumen-works/web-app/1207";

const width = (page: Page) => page.viewportSize()!.width;
const isWide = (page: Page) => width(page) >= 1024;

/** Below 1024 px the panel is a closed <details> above the view: open it. */
async function openPanel(page: Page) {
  if (isWide(page)) return;
  const summary = page.getByText(/^Threads and comments \(\d+\)$/);
  await expect(summary).toBeVisible();
  const details = page.locator("details", { has: summary });
  if ((await details.getAttribute("open")) === null) await summary.click();
}

const entry = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name });
const filter = (page: Page, name: "Unresolved" | "All") =>
  page.getByRole("button", { name, exact: true });
const thread = (page: Page, id: string) =>
  page.locator(`[data-thread-id="${id}"]`).first();

async function open(page: Page, address = F1) {
  await page.goto(address);
  await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
  await openPanel(page);
}

test("the default filter is Unresolved on my PR and All on a PR awaiting my review", async ({
  page,
}) => {
  await open(page, F1);
  await expect(filter(page, "Unresolved")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(filter(page, "All")).toHaveAttribute("aria-pressed", "false");
  // Resolved threads are not listed under Unresolved.
  await expect(entry(page, /src\/proration\/calc\.ts:5 /)).toHaveCount(0);

  await open(page, F2);
  await expect(filter(page, "All")).toHaveAttribute("aria-pressed", "true");
  await expect(entry(page, /src\/checkout\/validation\.ts:4 /)).toBeVisible();
});

test("an entry shows where, who, a state word, an excerpt and the reply count", async ({
  page,
}) => {
  await open(page, F1);
  const first = entry(page, /src\/proration\/calc\.ts:8 /);
  await expect(first).toContainText("priya-nair");
  await expect(first).toContainText("Unresolved");
  await expect(first).toContainText("Why a fixed 30-day cycle?");
  await expect(first).toContainText("1 reply");
  await expect(entry(page, /src\/billing\/plan-change\.ts:24 /)).toContainText(
    "59 replies",
  );
  // An outdated thread shows its original line and its state word.
  await expect(entry(page, /src\/billing\/plan-change\.ts:12 /)).toContainText(
    "Outdated",
  );
  // General comments come after the threads, under their own label and count.
  await expect(
    page.getByRole("heading", { name: "General comments (5)" }).first(),
  ).toBeVisible();
  await expect(
    entry(page, /General[\s\S]*tomas-berg[\s\S]*docs table is missing/),
  ).toBeVisible();
});

test("a review with no summary text is not listed", async ({ page }) => {
  await open(page, F1);
  // tomas-berg's review PRR_f1_2 is a bare "Commented": it has nothing to list.
  await expect(entry(page, /General\s*tomas-berg\s*(Done)?\s*$/)).toHaveCount(
    0,
  );
});

test("All shows everything, with Resolved threads and their state word", async ({
  page,
}) => {
  await open(page, F1);
  await filter(page, "All").click();
  await expect(entry(page, /src\/proration\/calc\.ts:5 /)).toContainText(
    "Resolved",
  );
  await expect(entry(page, /docs\/proration\.md:3 /)).toContainText("Resolved");
  await filter(page, "Unresolved").click();
  await expect(entry(page, /docs\/proration\.md:3 /)).toHaveCount(0);
});

test("the unresolved count is the number the inbox row shows", async ({
  page,
}) => {
  await page.goto("/");
  const row = page
    .getByRole("list", { name: "Pull requests" })
    .getByRole("listitem")
    .filter({ hasText: "#482" });
  const inbox = Number((await row.innerText()).match(/(\d+) unresolved/)![1]);
  expect(inbox).toBe(6);

  await open(page, F1);
  await expect(
    page.getByText(`${inbox} unresolved threads`).filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Threads" })
      .filter({ visible: true })
      .getByRole("listitem"),
  ).toHaveCount(inbox);
});

test("jump to a thread: the Files tab opens, its file opens, the thread is in view, focused and current; Escape returns to the entry", async ({
  page,
}) => {
  await open(page, F1);
  // Start on the Conversation, with the file's section closed, so the jump has work to do.
  await page.getByRole("tab", { name: /^Files changed/ }).click();
  await page
    .locator('details[data-file-path="src/proration/calc.ts"] > summary')
    .click();
  await expect(
    page.locator('details[data-file-path="src/proration/calc.ts"]'),
  ).not.toHaveAttribute("open", "");
  await page.getByRole("tab", { name: "Conversation" }).click();
  await openPanel(page);

  const link = entry(page, /src\/proration\/calc\.ts:8 /);
  await link.click();

  await expect(
    page.getByRole("tab", { name: /^Files changed/ }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.locator('details[data-file-path="src/proration/calc.ts"]'),
  ).toHaveAttribute("open", "");
  const target = thread(page, "PRT_f1_1");
  await expect(target).toBeVisible();
  await expect(target).toBeFocused();
  await expect(target).toHaveAttribute("data-current", "true");
  await expect(link).toHaveAttribute("aria-current", "true");
  await expect
    .poll(async () => {
      const box = await target.boundingBox();
      const view = page.viewportSize()!;
      return !!box && box.y >= 0 && box.y < view.height;
    })
    .toBe(true);

  await page.keyboard.press("Escape");
  await expect(link).toBeFocused();
});

test("jump to a general comment switches to the Conversation and focuses it", async ({
  page,
}) => {
  await open(page, F1);
  await page.getByRole("tab", { name: /^Files changed/ }).click();
  await openPanel(page);
  await entry(page, /General[\s\S]*Good point, checking the contract/).click();
  await expect(page.getByRole("tab", { name: "Conversation" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const target = page.locator("#timeline-IC_f1_2");
  await expect(target).toBeFocused();
  await expect(target).toHaveAttribute("data-current", "true");
});

test("keyboard only: Tab to an entry and press Enter to jump", async ({
  page,
}) => {
  await open(page, F1);
  const link = entry(page, /src\/proration\/calc\.ts:8 /);
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(thread(page, "PRT_f1_1")).toBeFocused();
});

test("below 1024 px the panel is a closed <details> above the view", async ({
  page,
}) => {
  test.skip(isWide(page), "narrow widths only");
  await page.goto(F1);
  await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
  const summary = page.getByText(/^Threads and comments \(\d+\)$/);
  await expect(summary).toBeVisible();
  const details = page.locator("details", { has: summary });
  await expect(details).not.toHaveAttribute("open", "");
  await expect(entry(page, /src\/proration\/calc\.ts:8 /)).toBeHidden();
  // It sits above the view.
  const panelBox = await summary.boundingBox();
  const viewBox = await page
    .getByRole("region", { name: "Description" })
    .boundingBox();
  expect(panelBox!.y).toBeLessThan(viewBox!.y);
  await summary.click();
  await expect(entry(page, /src\/proration\/calc\.ts:8 /)).toBeVisible();
});

test("from 1024 px the panel is a column beside the view", async ({ page }) => {
  test.skip(!isWide(page), "wide only");
  await page.goto(F1);
  await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
  const panelBox = await entry(
    page,
    /src\/proration\/calc\.ts:8 /,
  ).boundingBox();
  const viewBox = await page
    .getByRole("region", { name: "Description" })
    .boundingBox();
  expect(panelBox!.x).toBeGreaterThan(viewBox!.x + viewBox!.width - 1);
});

test("opening the panel and jumping read nothing but GitHub reads", async ({
  page,
}) => {
  await open(page, F1);
  await entry(page, /src\/proration\/calc\.ts:8 /).click();
  const log = await fixtureLog();
  for (const item of log) {
    expect(item.blocked, `${item.method} ${item.path}`).toBeFalsy();
  }
});

// The marks are written to the shared database: one at a time.
test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("Done hides a general comment under Unresolved, brings it back under All, and survives a reload", async ({
    page,
  }) => {
    await open(page, F1);
    const comment = /General[\s\S]*does this respect the grace period/;
    const item = page.locator("#timeline-IC_f1_1");
    const done = item.getByRole("button", { name: "Done (local)" });
    await expect(entry(page, comment)).toBeVisible();
    await expect(done).toHaveAttribute("aria-pressed", "false");

    await done.click();
    await expect(done).toHaveAttribute("aria-pressed", "true");
    await expect(entry(page, comment)).toHaveCount(0);
    await filter(page, "All").click();
    await expect(entry(page, comment)).toContainText("Done");

    // Saved: it is still done after a reload, and still hidden under Unresolved.
    await page.reload();
    await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
    await openPanel(page);
    await expect(
      page
        .locator("#timeline-IC_f1_1")
        .getByRole("button", { name: "Done (local)" }),
    ).toHaveAttribute("aria-pressed", "true");
    await filter(page, "Unresolved").click();
    await expect(entry(page, comment)).toHaveCount(0);

    // Unmarking brings it back.
    await page
      .locator("#timeline-IC_f1_1")
      .getByRole("button", { name: "Done (local)" })
      .click();
    await expect(entry(page, comment)).toBeVisible();
  });

  test("only a comment or a review with text can be marked done", async ({
    page,
  }) => {
    await open(page, F1);
    // The bare review (no text) and the commits have no Done control.
    await expect(
      page
        .locator('li[data-kind="commit"]')
        .getByRole("button", { name: "Done (local)" }),
    ).toHaveCount(0);
    await expect(
      page
        .locator("#timeline-PRR_f1_1")
        .getByRole("button", { name: "Done (local)" }),
    ).toHaveCount(1);
    await expect(
      page
        .locator('li[data-kind="review"]:not([id])')
        .getByRole("button", { name: "Done (local)" }),
    ).toHaveCount(0);
  });

  test("a PR that is not in my inbox has no Done control", async ({ page }) => {
    await page.goto("/pr/harbor-co/atlas/5000");
    await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Done (local)" }),
    ).toHaveCount(0);
  });
});
