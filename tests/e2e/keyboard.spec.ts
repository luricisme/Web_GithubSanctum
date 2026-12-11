import type { Locator } from "@playwright/test";
import { expect, test, type Page } from "./helpers/hydrated";

// Tab order in reading order: header, tabs, toolbar, then the first row.
const STOPS: ((page: Page) => Locator)[] = [
  (page) => page.getByRole("button", { name: "Refresh" }),
  (page) => page.getByRole("tab", { name: "My PRs" }),
  (page) => page.getByRole("searchbox", { name: /Search/ }),
  (page) => page.getByRole("combobox", { name: "Repository" }),
  (page) => page.getByRole("combobox", { name: "Sort" }),
  (page) => page.getByRole("switch", { name: "Hide drafts" }),
  (page) => page.getByRole("tabpanel"),
  (page) =>
    page.getByRole("list", { name: "Pull requests" }).getByRole("link").first(),
  (page) => page.getByRole("button", { name: /^Open in app/ }).first(),
  (page) => page.getByRole("link", { name: /^Open on GitHub/ }).first(),
];

test("Tab reaches every control in reading order, each with a visible outline (FR-022)", async ({
  page,
}) => {
  await page.goto("/");
  for (const stop of STOPS) {
    await page.keyboard.press("Tab");
    const target = stop(page);
    await expect(target).toBeFocused();
    const outline = await target.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).toBeGreaterThan(0);
  }
});

test("arrow keys move between the two tabs", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "My PRs" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "Awaiting my review" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "My PRs" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("a truncated title shows its full value in the tooltip on keyboard focus, and Escape hides it (FR-021, WCAG 1.4.13)", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", {
    name: /^Replace the legacy synchronous notification dispatcher/,
  });
  const tooltip = page
    .locator("[data-tooltip]")
    .filter({ hasText: "reports delivery metrics" });
  await expect(tooltip).toBeHidden();
  await link.scrollIntoViewIfNeeded();
  await link.focus();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("UTC");
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
});

test("a truncated title shows its full value in the tooltip on hover", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", {
    name: /^Replace the legacy synchronous notification dispatcher/,
  });
  await link.scrollIntoViewIfNeeded();
  await link.hover();
  await expect(
    page
      .locator("[data-tooltip]")
      .filter({ hasText: "reports delivery metrics" }),
  ).toBeVisible();
});
