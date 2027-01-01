import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { fileList, openRuleSets } from "./helpers/files";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 015 (specs/015-desktop-ui-fixes): pointer cursor, the two AI panels, the rule set dropdown, the file
// tree and the full-width file area. The title link is in inbox.spec.ts, notes under their line in
// pr-notes.spec.ts.

const F1 = "/pr/lumen-works/billing-api/482?tab=files"; // my own PR: it has both AI panels
const F2 = "/pr/lumen-works/web-app/1207?tab=files";

const review = (page: Page) => page.getByTestId("ai-run-panel");
const resolve = (page: Page) => page.getByTestId("resolve-panel");
const box = async (target: Locator) => {
  const { x, y, width, height } = (await target.boundingBox())!;
  return { x, y, width, height };
};
const cursor = (target: Locator) =>
  target.evaluate((el) => getComputedStyle(el).cursor);
const sideways = (page: Page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );

test("the changed files are a tree: folders close and open, and the file in view is marked", async ({
  page,
}) => {
  await page.goto(F2);
  await page
    .locator("[data-pr-frame][data-hydrated]")
    .waitFor({ state: "attached" });
  const list = await fileList(page);
  const links = list.getByRole("link");
  const total = await links.count();
  expect(total).toBeGreaterThan(1);

  // The diffs are in the order of the tree.
  const titles = await links.evaluateAll((els) =>
    els.map((el) => el.getAttribute("href")!.slice(1)),
  );
  expect(
    await page
      .locator("details[data-file-path]")
      .evaluateAll((els) => els.map((el) => el.id)),
  ).toEqual(titles);

  // By keyboard: a folder is a native disclosure.
  const folder = list.locator("summary").first();
  await folder.focus();
  await page.keyboard.press("Enter");
  expect(await links.count()).toBeLessThan(total);
  await page.keyboard.press("Enter");
  await expect(links).toHaveCount(total);

  await links.last().click();
  await expect(links.last()).toHaveAttribute("aria-current", "true");
  await expect(list.locator('[aria-current="true"]')).toHaveCount(1);
  await page.mouse.move(400, 400);
  await page.keyboard.press("Control+Home");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(links.first()).toHaveAttribute("aria-current", "true");
});

test("the file area uses the whole window; the rest keeps the page width; nothing scrolls sideways", async ({
  page,
}) => {
  for (const width of [375, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(F2);
    await expect(page.locator("details[data-file-path]").first()).toBeVisible();
    expect(await sideways(page), `${width}px`).toBeLessThanOrEqual(0);
  }
  const client = await page.evaluate(
    () => document.documentElement.clientWidth,
  );
  const list = await box(await fileList(page));
  const code = await box(page.locator("details[data-file-path]").first());
  expect(list.x).toBeLessThanOrEqual(24);
  expect(client - (code.x + code.width)).toBeLessThanOrEqual(24);
  const title = await box(page.getByRole("heading", { level: 1 }));
  expect(title.x, "the header keeps the page width").toBeGreaterThan(200);

  // Scrolled, the row of tabs covers the whole width of the files and none of the tree.
  await page.evaluate(() => window.scrollTo(0, 900));
  const tabs = page.locator("[data-tab-row]");
  await expect.poll(async () => (await box(tabs)).y).toBe(0);
  const row = await box(tabs);
  expect(row.x).toBeLessThanOrEqual(list.x);
  expect(row.x + row.width).toBeGreaterThanOrEqual(code.x + code.width);
  expect((await box(await fileList(page))).y).toBeGreaterThanOrEqual(
    row.height,
  );
  expect((await box(page.getByRole("tablist"))).x).toBeCloseTo(title.x, 0);
});

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("every line number is level with its line of code, in both layouts", async ({
    page,
  }) => {
    for (const layout of ["unified", "split"]) {
      await page.goto(F2);
      await page
        .locator("[data-pr-frame][data-hydrated]")
        .waitFor({ state: "attached" });
      if (layout === "split")
        await page.getByRole("button", { name: "Split" }).click();
      await expect(
        page.locator(`table[data-layout="${layout}"]`).first(),
      ).toBeVisible();
      // The middle of each number against the middle of the first line of code in its row.
      const { numbers, off } = await page.evaluate(() => {
        const off: string[] = [];
        let numbers = 0;
        for (const cell of document.querySelectorAll(
          "details[open] table[data-layout] td.tabular",
        )) {
          const number = [...cell.childNodes].find(
            (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
          );
          // The page also holds the other layout, hidden.
          if (!number || !cell.checkVisibility()) continue;
          numbers += 1;
          const range = document.createRange();
          range.selectNodeContents(number);
          const text = range.getBoundingClientRect();
          const code = cell.parentElement!.lastElementChild!;
          const line =
            code.getBoundingClientRect().top +
            parseFloat(getComputedStyle(code).lineHeight) / 2;
          const gap = Math.abs(text.top + text.height / 2 - line);
          if (gap > 2) off.push(`${number.textContent}: ${gap}`);
        }
        return { numbers, off };
      });
      expect(numbers, layout).toBeGreaterThan(20);
      expect(off, layout).toEqual([]);
    }
  });

  test("everything clickable shows the pointer, a disabled control does not", async ({
    page,
  }) => {
    await page.goto(F1);
    const run = review(page).getByRole("button", { name: "Self-review" });
    await expect(run).toBeEnabled();
    expect(await cursor(run)).toBe("pointer");
    expect(await cursor(page.getByRole("tab").first())).toBe("pointer");
    expect(await cursor(review(page).getByLabel("Model"))).toBe("pointer");
    expect(await cursor(review(page).getByTestId("rule-sets-field"))).toBe(
      "pointer",
    );
    expect(
      await cursor(page.locator("details[data-file-path] summary").first()),
    ).toBe("pointer");
    const start = page.getByTestId("resolve-start");
    await expect(start).toBeDisabled();
    expect(await cursor(start)).not.toBe("pointer");
  });

  test("both AI panels have the same fields at the same places and sizes, focused or not", async ({
    page,
  }) => {
    await page.goto(F1);
    await expect(
      review(page).getByRole("button", { name: "Self-review" }),
    ).toBeEnabled();
    const layout = async (panel: Locator) => {
      const origin = await box(panel);
      const at = async (target: Locator) => {
        const b = await box(target);
        return [b.x - origin.x, b.y - origin.y, b.width, b.height].map(
          Math.round,
        );
      };
      return {
        title: (await at(panel.getByRole("heading").first())).slice(0, 2),
        model: await at(panel.getByLabel("Model")),
        ruleSets: await at(panel.getByTestId("rule-sets-field")),
        instruction: await at(panel.getByLabel(/Instruction/)),
      };
    };
    expect(await layout(resolve(page))).toEqual(await layout(review(page)));

    for (const panel of [review(page), resolve(page)]) {
      const field = panel.getByLabel(/Instruction/);
      await field.scrollIntoViewIfNeeded();
      const before = await box(field);
      await field.focus();
      await field.fill("A line\n".repeat(20));
      expect(await box(field)).toEqual(before);
    }

    // The run button ends level with the instruction box.
    const field = await box(review(page).getByLabel(/Instruction/));
    const run = await box(
      review(page).getByRole("button", { name: "Self-review" }),
    );
    expect(
      Math.abs(run.y + run.height - (field.y + field.height)),
    ).toBeLessThanOrEqual(1);
  });

  test("the rule set field stays the same height with 51 sets, and ticks, clears and selects all", async ({
    page,
  }) => {
    await page.goto(F1);
    const field = review(page).getByTestId("rule-sets-field");
    await expect(field).toHaveText("Review conventions");
    const one = await box(field);
    await fixtureAction({ name: "seedRuleSets", count: 50 });
    await page.reload();
    await expect(field).toContainText("+49 more");
    expect(await box(field)).toEqual(one);
    expect(await sideways(page)).toBeLessThanOrEqual(0);

    const list = await openRuleSets(review(page));
    await expect(list.getByRole("checkbox")).toHaveCount(51);
    // The open list is not in a11y.spec.ts.
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await list.getByRole("button", { name: "Clear" }).click();
    await expect(field).toHaveText("None");
    await list.getByRole("checkbox", { name: "Review conventions" }).check();
    await expect(field).toHaveText("Review conventions");
    await list
      .getByRole("checkbox", { name: "Extra rule set 7", exact: true })
      .check();
    await expect(field).toContainText("Extra rule set 7");
    await list.getByRole("button", { name: "Select all" }).click();
    await expect(field).toContainText("+49 more");
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(field).toBeFocused();
    // The other panel keeps its own choice.
    await expect(resolve(page).getByTestId("rule-sets-field")).toContainText(
      "+49 more",
    );
  });

  test("a run uses the rule sets that are ticked", async ({ page }) => {
    await page.goto(F2);
    const list = await openRuleSets(review(page));
    await list.getByRole("button", { name: "Clear" }).click();
    await page.keyboard.press("Escape");
    await review(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(review(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(/Rule: Name things/)).toHaveCount(0);
  });
});
