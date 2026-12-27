import { expect, test } from "@playwright/test";
import { fixtureAction, fixtureWrites, resetStack } from "./helpers/stack";

// Feature 009, User Story 5: Fix with AI on the findings of my own self-review. On F1 (a PR I wrote) the canned
// self-review gives findings; ticking one turns the same button into Fix with AI, its proposal sits under the
// finding, and a pushed fix is never answered on GitHub because no reviewer asked for it.

const F1 = "/pr/lumen-works/billing-api/482?tab=files";

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("a ticked finding becomes a Fix with AI proposal under it, goes into the commit and gets no reply", async ({
    page,
  }) => {
    await page.goto(F1);
    await expect(page.getByTestId("resolve-panel")).toBeVisible();
    await page.getByRole("button", { name: "Self-review" }).click();
    const finding = page
      .locator('main article[data-source="ai"]:visible')
      .first();
    await expect(finding).toBeVisible({ timeout: 30_000 });
    // Fix with AI is offered on the AI findings of my self-review only.
    await finding.getByTestId("resolve-target").click();
    await expect(page.getByTestId("resolve-start")).toHaveText("Fix with AI");
    await page.getByTestId("resolve-start").click();
    const proposal = finding.getByTestId("proposal-box");
    await expect(proposal).toBeVisible({ timeout: 20_000 });
    await proposal.getByRole("button", { name: "Approve" }).click();
    await expect(proposal).toHaveAttribute("data-proposal-state", "approved");

    const dock = page.getByTestId("resolve-dock");
    await dock.getByTestId("resolve-apply").click();
    await expect(page.getByTestId("combined-diff")).toBeVisible();
    await dock.getByTestId("resolve-commit").click();
    await expect(
      page.getByTestId("commit-dialog").getByLabel("Commit message"),
    ).toHaveValue(/Fix issues found in self-review/);
    await page.getByTestId("commit-confirm").click();
    await page
      .getByTestId("commit-dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await expect(proposal).toHaveAttribute("data-proposal-state", "pushed");

    // No reviewer asked for it: nothing to reply to, and nothing was sent to GitHub.
    await dock.getByTestId("resolve-replies").click();
    const replies = page.getByTestId("reply-dialog");
    await expect(replies.getByTestId("reply-row")).toHaveCount(0);
    await expect(replies).toContainText("nothing to reply to");
    expect(await fixtureWrites()).toEqual([]);
  });

  test("a review of someone else's PR has no Fix with AI", async ({ page }) => {
    await fixtureAction({ name: "seedReviewDraft" });
    await page.goto("/pr/lumen-works/web-app/1207?tab=files");
    await expect(
      page.locator('main article[data-source="ai"]:visible').first(),
    ).toBeVisible();
    await expect(page.getByTestId("resolve-target")).toHaveCount(0);
    await expect(page.getByTestId("resolve-panel")).toHaveCount(0);
  });
});
