import { expect, test } from "./helpers/hydrated";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 007: the PR page with its AI run panel and a draft review (a finding, my own comment and one
// from a GitHub pending review), in both themes. Baselines change only through
// `npm run test:visual:update` (pinned image), never in CI.
const PAGE = "/pr/lumen-works/web-app/1207?tab=files";

for (const scheme of ["light", "dark"] as const) {
  test.describe(`pr-review-draft ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
      await fixtureAction({ name: "seedReviewDraft" });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    // Feature 008: the pieces that exist only in the new layout. The file list opens from its "Files (n)"
    // button below 1360px, and the top bar is one row at every width.
    test(
      "the Files button opens the file list",
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto(PAGE);
        const disclosure = page.locator("[data-files-disclosure]");
        test.skip(!(await disclosure.isVisible()), "the rail shows at 1360px");
        await disclosure.locator("> summary").click();
        await page.evaluate(() => document.fonts.ready);
        await expect(disclosure).toHaveScreenshot(
          `pr-files-disclosure-${scheme}.png`,
        );
      },
    );

    test(
      "the top bar and the AI toolbar",
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto(PAGE);
        await expect(page.getByTestId("ai-run-panel")).toHaveAttribute(
          "data-state",
          "ready",
        );
        await page.evaluate(() => document.fonts.ready);
        await expect(page.getByRole("banner")).toHaveScreenshot(
          `nav-bar-${scheme}.png`,
        );
        await expect(page.getByTestId("ai-run-panel")).toHaveScreenshot(
          `ai-toolbar-${scheme}.png`,
        );
      },
    );

    test(
      `${PAGE} with a draft matches the approved baseline`,
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto(PAGE);
        await expect(page.getByTestId("ai-run-panel")).toHaveAttribute(
          "data-state",
          "ready",
        );
        await expect(
          page.locator("main article[data-source]").first(),
        ).toBeVisible();
        await expect(page.locator('[data-state="loading"]')).toHaveCount(0);
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`pr-review-draft-${scheme}.png`, {
          fullPage: true,
        });
      },
    );
  });
}

// Feature 011: the AI toolbar with the "Linked issues" line, and with the result of a run (loaded issues,
// the open defect, a key that was not permitted). Light theme.
test.describe("linked issues in the AI panel", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedLinkedIssues" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test(
    "the keys line and the result match the approved baseline",
    { tag: "@visual" },
    async ({ page }) => {
      await page.goto(PAGE);
      const panel = page.getByTestId("ai-run-panel");
      await expect(page.getByTestId("linked-issues-line")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(panel).toHaveScreenshot("ai-toolbar-linked-issues.png");
      await panel.getByRole("button", { name: "Review with AI" }).click();
      await expect(page.getByTestId("linked-issues-result")).toBeVisible({
        timeout: 20_000,
      });
      await page.evaluate(() => document.fonts.ready);
      await expect(panel).toHaveScreenshot("ai-panel-linked-issues-result.png");
    },
  );
});
