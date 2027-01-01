import { expect, test, type Page } from "@playwright/test";
import { fileList } from "./helpers/files";
import { fixtureLog, resetStack, setFixtureVariant } from "./helpers/stack";

// US2 scenarios 1 to 8 on F1 (lumen-works/billing-api#482), F2 (lumen-works/web-app#1207) and F6
// (harbor-co/atlas#5000, not in the inbox, 300 files).

const F1 = "/pr/lumen-works/billing-api/482";
const F2 = "/pr/lumen-works/web-app/1207";
const F6 = "/pr/harbor-co/atlas/5000";

const filesTab = (page: Page) =>
  page.getByRole("tab", { name: /^Files changed/ });
const panel = (page: Page) => page.getByRole("tabpanel");
const section = (page: Page, path: string) =>
  page.locator(`details[data-file-path="${path}"]`);
const viewed = (page: Page, path: string) =>
  page.getByRole("checkbox", { name: `Viewed (local): ${path}` });
const thread = (page: Page, id: string) =>
  page.locator(`[data-thread-id="${id}"]`).first();

async function openFiles(page: Page, address = F1) {
  await page.goto(address);
  await filesTab(page).click();
  await expect(panel(page)).toContainText("files");
}

const width = (page: Page) => page.viewportSize()!.width;

test("the Files changed tab shows the totals and every file with its change type", async ({
  page,
}) => {
  await page.goto(F1);
  await expect(page.getByRole("tab")).toHaveCount(2);
  await expect(filesTab(page)).toHaveText("Files changed (4)");
  await filesTab(page).click();
  await expect(page).toHaveURL(/[?&]tab=files/);
  await expect(panel(page)).toContainText("4 files");
  await expect(panel(page)).toContainText("0 viewed");

  const list = await fileList(page);
  // Feature 015 (FR-005): the list is a folder tree; a row has the file's own name and its path as tooltip.
  await expect(list.getByRole("link")).toHaveCount(4);
  const added = list.getByTitle("src/proration/calc.test.ts");
  await expect(added).toContainText("Added calc.test.ts");
  const calc = list.getByTitle("src/proration/calc.ts", { exact: true });
  await expect(calc).toContainText("Modified calc.ts");
  await expect(calc).toContainText("thread");
});

test("?tab=files opens the Files changed view", async ({ page }) => {
  await page.goto(`${F1}?tab=files`);
  await expect(filesTab(page)).toHaveAttribute("aria-selected", "true");
  await expect(panel(page)).toContainText("4 files");
});

test("each file is a closable section; a file link opens its section", async ({
  page,
}) => {
  await openFiles(page);
  const calc = section(page, "src/proration/calc.ts");
  await expect(calc).toHaveAttribute("open", "");
  await calc.locator("summary").first().click();
  await expect(calc).not.toHaveAttribute("open", "");
  await (
    await fileList(page)
  )
    .getByTitle("src/proration/calc.ts", { exact: true })
    .click();
  await expect(calc).toHaveAttribute("open", "");
});

test("the unified diff is a table of numbered, signed lines that scrolls on its own", async ({
  page,
}) => {
  await openFiles(page);
  const table = section(page, "src/proration/calc.ts").locator(
    'table[data-layout="unified"]',
  );
  await expect(table).toBeVisible();
  await expect(table).toContainText("const ratio = daysLeft / DAYS_IN_CYCLE;");
  // Removed and added lines carry words for assistive technology as well as colour.
  await expect(
    table.locator("tr .sr-only", { hasText: "Removed" }).first(),
  ).toBeAttached();
  await expect(
    table.locator("tr .sr-only", { hasText: "Added" }).first(),
  ).toBeAttached();
  const region = section(page, "src/proration/calc.ts").getByRole("region", {
    name: "Changes in src/proration/calc.ts",
  });
  // Feature 008 (spec FR-003) replaces feature 004's "the code never wraps and scrolls in its own box"
  // with "the code wraps and keeps its indent". The region stays focusable and keeps its own scroll
  // below 1024px; from 1024px it does not scroll, and the page never scrolls sideways.
  await expect(region).toHaveAttribute("tabindex", "0");
  const width = page.viewportSize()!.width;
  await expect(region).toHaveCSS(
    "overflow-x",
    width < 1024 ? "auto" : "visible",
  );
  await expect(
    table.locator("td", { hasText: "const ratio = daysLeft" }).first(),
  ).toHaveCSS("white-space", "pre-wrap");
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("threads sit under their lines, with state words, suggestions and long threads", async ({
  page,
}) => {
  await openFiles(page);
  const under = (id: string) =>
    thread(page, id).evaluate((box) => {
      const previous = box.closest("tr")!.previousElementSibling!;
      return Array.from(previous.children, (cell) => cell.textContent);
    });

  // RIGHT thread: under new line 8. LEFT thread: under old line 9. Range: under its last line.
  expect((await under("PRT_f1_1"))[1]).toBe("8");
  expect((await under("PRT_f1_3"))[0]).toBe("9");
  expect((await under("PRT_f1_2"))[1]).toBe("10");
  await expect(thread(page, "PRT_f1_1")).toContainText("Unresolved");
  await expect(thread(page, "PRT_f1_1")).toContainText(
    "Why a fixed 30-day cycle?",
  );

  // A suggestion shows what it replaces and what it adds, and offers no apply control.
  const suggestion = thread(page, "PRT_f1_2");
  await expect(suggestion).toContainText("Suggested change");
  await expect(suggestion).toContainText("return roundMoney(amount * ratio);");
  await expect(suggestion).toContainText(
    "return roundMoney(amount * (daysLeft / DAYS_IN_CYCLE));",
  );
  await expect(
    page.getByRole("button", { name: /apply|commit suggestion/i }),
  ).toHaveCount(0);

  // 60 comments on GitHub, 50 read.
  await expect(thread(page, "PRT_f1_5")).toContainText(
    "10 more comments on GitHub",
  );
});

test("a resolved thread is collapsed and opens on demand", async ({ page }) => {
  await openFiles(page);
  const resolved = thread(page, "PRT_f1_7");
  await expect(resolved).toContainText("Resolved");
  await expect(resolved).toContainText("Resolved by priya-nair");
  await expect(resolved.getByText("Done: DAYS_IN_CYCLE.")).toBeHidden();
  await resolved.locator("summary").click();
  await expect(resolved.getByText("Done: DAYS_IN_CYCLE.")).toBeVisible();
});

test("an outdated thread is at the end of its file with the code it was written against", async ({
  page,
}) => {
  await openFiles(page);
  const outdated = thread(page, "PRT_f1_6");
  await expect(outdated).toContainText("Outdated");
  await expect(outdated).toContainText(
    "The code this thread was written against",
  );
  await expect(outdated).toContainText("db.write(id, plan);");
  await expect(outdated).toContainText("This write is not awaited.");
  const inFile = section(page, "src/billing/plan-change.ts");
  await expect(inFile.locator('[data-thread-id="PRT_f1_6"]')).toHaveCount(1);
  // Not under a line: it is after the diff table, not inside it.
  await expect(inFile.locator('table [data-thread-id="PRT_f1_6"]')).toHaveCount(
    0,
  );
});

test("F2: the four kinds of file say what they are, and orphan threads are listed", async ({
  page,
}) => {
  await openFiles(page, F2);
  await expect(panel(page)).toContainText("14 files");
  await expect(section(page, "src/checkout/types.ts")).toContainText(
    "Renamed, no content changes",
  );
  await expect(section(page, "assets/checkout-banner.png")).toContainText(
    "Binary or empty file: no text changes to show",
  );
  await expect(section(page, "src/checkout/.gitkeep")).toContainText(
    "Binary or empty file: no text changes to show",
  );
  await expect(section(page, "generated/schema.gen.ts")).toContainText(
    "Diff too large to show: open on GitHub",
  );
  await expect(section(page, "src/checkout/Field.tsx")).toContainText(
    "src/checkout/Input.tsx → src/checkout/Field.tsx",
  );
  await expect(section(page, "src/checkout/Field.tsx")).toContainText(
    "Renamed",
  );

  const orphans = page.getByRole("region", {
    name: "Threads on files not in this diff",
  });
  await expect(orphans).toContainText("src/checkout/Old.tsx");
  await expect(orphans).toContainText("This file is gone in the PR");
  await expect(orphans).toContainText("Unresolved");
});

test("a PR with 300 files starts its large files closed, and offers no marks when it is not in the inbox", async ({
  page,
}) => {
  await openFiles(page, F6);
  await expect(panel(page)).toContainText("300 files");
  await expect(panel(page)).toContainText(
    "This pull request is not in your inbox, so marks are not saved.",
  );
  // No Viewed checkbox in the view; the AI run panel above it has its own controls (feature 007).
  await expect(panel(page).getByRole("checkbox")).toHaveCount(0);
  const sections = panel(page).locator("details[data-file-path]");
  expect(await sections.count()).toBe(300);
  const closed = await sections.evaluateAll(
    (nodes) =>
      nodes.filter((node) => !(node as HTMLDetailsElement).open).length,
  );
  expect(closed).toBeGreaterThan(0);
  // Closed content is in the page but not laid out, so the page stays short.
  const height = await page.evaluate(
    () => document.documentElement.scrollHeight,
  );
  expect(height).toBeLessThan(200_000);
});

test("switching between Conversation and Files changed keeps each view's scroll position (FR-003)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(F1);
  await expect(page.getByTestId("ai-run-panel")).toHaveAttribute(
    "data-state",
    "ready",
  );
  // The Resolve panel, under it, loads by itself and would still move the page.
  await expect(page.locator('[data-state="loading"]')).toHaveCount(0);
  // A tab can only be clicked while it is on screen, and focusing it scrolls it into view, so both positions
  // are chosen around the tab bar wherever the page above it puts it.
  const bar = await page.evaluate(
    () =>
      document.querySelector('[role="tablist"]')!.getBoundingClientRect().top +
      window.scrollY,
  );
  const conversation = Math.max(1, Math.round(bar) - 120);
  const files = Math.round(bar) + 60;
  await page.evaluate((y) => window.scrollTo(0, y), conversation);
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBe(conversation);
  await filesTab(page).click();
  await page.evaluate((y) => window.scrollTo(0, y), files);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(files);

  await page.getByRole("tab", { name: "Conversation" }).click();
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBe(conversation);
  await filesTab(page).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(files);
});

test("the fixture GitHub saw reads only", async ({ page }) => {
  await openFiles(page, F2);
  const log = await fixtureLog();
  expect(log.length).toBeGreaterThan(0);
  for (const entry of log) {
    expect(entry.blocked, `${entry.method} ${entry.path}`).toBeFalsy();
    expect(
      entry.method === "GET" || (entry.method === "POST" && entry.operation),
      `${entry.method} ${entry.path}`,
    ).toBeTruthy();
  }
});

// The tests below change the shared database or the fixture GitHub: one at a time.
test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("Unified and Split: the choice is saved, kept for the next PR, and falls back below 768 px", async ({
    page,
  }) => {
    await openFiles(page);
    const unified = page.getByRole("button", { name: "Unified" });
    const split = page.getByRole("button", { name: "Split" });
    await expect(unified).toHaveAttribute("aria-pressed", "true");
    await expect(split).toHaveAttribute("aria-pressed", "false");

    await split.click();
    await expect(split).toHaveAttribute("aria-pressed", "true");
    const calc = section(page, "src/proration/calc.ts");
    await expect(calc.locator('table[data-layout="split"]')).toHaveCount(1);
    if (width(page) >= 768) {
      await expect(calc.locator('table[data-layout="split"]')).toBeVisible();
      await expect(calc.locator('table[data-layout="unified"]')).toBeHidden();
    } else {
      await expect(calc.locator('table[data-layout="unified"]')).toBeVisible();
      await expect(
        page.getByText("Split needs a wider screen, so unified is shown here."),
      ).toBeVisible();
    }

    // Saved: after a reload and for another pull request.
    await page.goto(`${F1}?tab=files`);
    await expect(page.getByRole("button", { name: "Split" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.goto(`${F2}?tab=files`);
    await expect(page.getByRole("button", { name: "Split" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByRole("button", { name: "Unified" }).click();
    await expect(page.getByRole("button", { name: "Unified" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("at 375 px Split shows the unified diff and says why", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await openFiles(page);
    await page.getByRole("button", { name: "Split" }).click();
    const calc = section(page, "src/proration/calc.ts");
    await expect(calc.locator('table[data-layout="unified"]')).toBeVisible();
    await expect(calc.locator('table[data-layout="split"]')).toBeHidden();
    await expect(
      page.getByText("Split needs a wider screen, so unified is shown here."),
    ).toBeVisible();
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
  test("Viewed: the counter follows, the section closes, and the mark survives a reload", async ({
    page,
  }) => {
    await openFiles(page);
    const calc = section(page, "src/proration/calc.ts");
    await expect(calc).toHaveAttribute("open", "");
    const checkbox = viewed(page, "src/proration/calc.ts");
    await expect(checkbox).toHaveAccessibleName(/\(local\)/);

    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await expect(panel(page)).toContainText("1 viewed");
    await expect(calc).not.toHaveAttribute("open", "");

    await page.reload();
    await filesTab(page).click();
    await expect(viewed(page, "src/proration/calc.ts")).toBeChecked();
    await expect(panel(page)).toContainText("1 viewed");

    // Unmarking leaves the section as it is, and the counter goes back.
    await viewed(page, "src/proration/calc.ts").click();
    await expect(panel(page)).toContainText("0 viewed");
    await expect(section(page, "src/proration/calc.ts")).not.toHaveAttribute(
      "open",
      "",
    );
  });

  test("the checkbox does not toggle the section, and a keyboard user reaches both", async ({
    page,
  }) => {
    await openFiles(page);
    const calc = section(page, "src/proration/calc.ts");
    const checkbox = viewed(page, "src/proration/calc.ts");
    await checkbox.focus();
    await page.keyboard.press("Space");
    await expect(checkbox).toBeChecked();
    // Marking closed it, so open it again from the summary with the keyboard.
    await calc.locator("summary").first().focus();
    await page.keyboard.press("Enter");
    await expect(calc).toHaveAttribute("open", "");
    await checkbox.focus();
    await page.keyboard.press("Space");
    await expect(checkbox).not.toBeChecked();
    // Unmarking did not close the section.
    await expect(calc).toHaveAttribute("open", "");
  });

  test("a viewed mark is cleared when the file changes, and the others stay", async ({
    page,
  }) => {
    await openFiles(page, F2);
    await viewed(page, "src/checkout/form.tsx").click();
    await viewed(page, "src/checkout/validation.ts").click();
    await expect(panel(page)).toContainText("2 viewed");

    await setFixtureVariant("later");
    await page.goto(`${F2}?tab=files`);
    await expect(viewed(page, "src/checkout/form.tsx")).not.toBeChecked();
    await expect(viewed(page, "src/checkout/validation.ts")).toBeChecked();
    await expect(panel(page)).toContainText("1 viewed");
  });
});
