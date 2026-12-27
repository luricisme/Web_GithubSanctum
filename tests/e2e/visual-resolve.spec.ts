import { expect, test, type Page } from "./helpers/hydrated";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 009: the new states of the PR page I wrote (F1), in both themes: the Resolve with AI card, a proposal
// in its box (proposed, approved, no change), the dock after Apply, and the two confirms. Baselines change only
// through `npm run test:visual:update` (pinned image), never in CI.
const F1 = "/pr/lumen-works/billing-api/482?tab=files";

const targets = (page: Page) =>
  page.locator('[data-thread-id] [data-testid="resolve-target"]');
const boxes = (page: Page) =>
  page.locator('main [data-testid="proposal-box"]:visible');

async function withProposals(page: Page) {
  await page.goto(F1);
  await expect(page.getByTestId("resolve-panel")).toBeVisible();
  await targets(page).nth(0).click();
  await targets(page).nth(1).click();
  await page.getByTestId("resolve-start").click();
  await expect(boxes(page).nth(1)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`resolve ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the Resolve with AI card", { tag: "@visual" }, async ({ page }) => {
      await page.goto(F1);
      await expect(page.getByTestId("resolve-panel")).toBeVisible();
      await targets(page).nth(0).click();
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId("resolve-panel")).toHaveScreenshot(
        `resolve-panel-${scheme}.png`,
      );
    });

    test(
      "a proposal with a change and one with no change",
      { tag: "@visual" },
      async ({ page }) => {
        await withProposals(page);
        await boxes(page)
          .nth(0)
          .getByRole("button", { name: "Approve" })
          .click();
        await expect(boxes(page).nth(0)).toHaveAttribute(
          "data-proposal-state",
          "approved",
        );
        await expect(boxes(page).nth(0)).toHaveScreenshot(
          `proposal-approved-${scheme}.png`,
        );
        await expect(boxes(page).nth(1)).toHaveScreenshot(
          `proposal-no-change-${scheme}.png`,
        );
      },
    );

    test(
      "the dock after Apply, and the commit and reply confirms",
      { tag: "@visual" },
      async ({ page }) => {
        await withProposals(page);
        await boxes(page)
          .nth(0)
          .getByRole("button", { name: "Approve" })
          .click();
        await boxes(page)
          .nth(1)
          .getByRole("button", { name: "Approve" })
          .click();
        const dock = page.getByTestId("resolve-dock");
        await dock.getByTestId("resolve-apply").click();
        await expect(page.getByTestId("combined-diff")).toBeVisible();
        await expect(dock).toHaveScreenshot(
          `resolve-dock-applied-${scheme}.png`,
        );
        await dock.getByTestId("resolve-commit").click();
        const commit = page.getByTestId("commit-dialog");
        await expect(commit.getByTestId("combined-diff")).toBeVisible();
        await expect(commit).toHaveScreenshot(`commit-dialog-${scheme}.png`);
        await page.getByTestId("commit-confirm").click();
        await commit
          .getByRole("button", { name: "Close", exact: true })
          .click();
        await dock.getByTestId("resolve-replies").click();
        const replies = page.getByTestId("reply-dialog");
        await expect(replies.getByTestId("reply-row").first()).toBeVisible();
        await expect(replies).toHaveScreenshot(`reply-dialog-${scheme}.png`);
      },
    );
  });
}
