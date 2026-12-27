import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/hydrated";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 010: the activity log with its filters, and rule stats in Setup, Rule sets.

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedActivity" });
  });
  test.afterAll(async () => {
    await resetStack();
  });

  test("lists the writes newest first and filters them by repository and type", async ({
    page,
  }) => {
    await page.goto("/activity");
    const rows = page.getByRole("main").getByRole("listitem");
    await expect(rows).toHaveCount(5);
    await expect(rows.first()).toContainText("Ran the quick check");
    await expect(rows.filter({ hasText: "not pushed" })).toContainText(
      "Failed",
    );
    await expect(rows.filter({ hasText: "not pushed" })).toContainText(
      "Reason: push branch moved",
    );

    await page.getByLabel("Repository").selectOption("lumen-works/billing-api");
    await page.getByLabel("Type").selectOption("replies");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(rows).toHaveCount(1);
    await page.reload();
    await expect(rows).toHaveCount(1);
    await expect(page.getByLabel("Type")).toHaveValue("replies");

    await page.getByLabel("Repository").selectOption("lumen-works/web-app");
    await page.getByRole("button", { name: "Filter" }).click();
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(rows).toHaveCount(5);
    await expect(page.getByLabel("Type")).toHaveValue("");
  });

  for (const colorScheme of ["light", "dark"] as const)
    test(`has no WCAG violations and no sideways scroll with entries, ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      for (const path of ["/activity", "/setup/rule-sets"]) {
        await page.goto(path);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
    });

  test("shows how each rule has done", async ({ page }) => {
    await page.goto("/setup/rule-sets");
    await expect(
      page.locator('[data-rule-stat="Name things for what they hold"]'),
    ).toContainText("2 findings · 1 posted · 0 fixed · 1 deleted (1 wrong)");
    await expect(
      page.locator('[data-rule-stat="Keep functions short"]'),
    ).toContainText("No findings yet");
    await expect(
      page.locator('[data-rule-stat="A rule I removed"]'),
    ).toContainText("no longer in your rule sets");
  });
});
