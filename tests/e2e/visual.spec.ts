import { expect, test } from "@playwright/test";

// Baselines change only through `npm run test:visual:update` (pinned image), never in CI (FR-015).
test(
  "home page matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveScreenshot("home.png", { fullPage: true });
  },
);
