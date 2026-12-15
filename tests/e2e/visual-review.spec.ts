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
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`pr-review-draft-${scheme}.png`, {
          fullPage: true,
        });
      },
    );
  });
}
