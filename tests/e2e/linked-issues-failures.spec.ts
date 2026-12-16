import { expect, test, type Page } from "@playwright/test";
import {
  clearFixtureJira,
  fixtureAction,
  resetStack,
  setFixtureJira,
} from "./helpers/stack";

// Feature 011, User Story 4: a bad Jira day never blocks a review, and the panel says what is missing.

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const panel = (page: Page) => page.getByTestId("ai-run-panel");

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    clearFixtureJira();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedLinkedIssues" });
  });
  test.afterEach(async () => {
    await resetStack();
    clearFixtureJira();
  });

  test("one forbidden key is named and the review still has findings", async ({
    page,
  }) => {
    await page.goto(F2);
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(panel(page).getByTestId("run-result")).toContainText(
      "The review finished",
    );
    await expect(
      panel(page).getByRole("list", { name: "Issues not loaded" }),
    ).toContainText("FOR-2");
    await expect(
      page.locator('main article[data-source="ai"]:visible').first(),
    ).toBeVisible();
  });

  test("rejected credentials give one notice and the review still has findings", async ({
    page,
  }) => {
    await page.goto(F2);
    await expect(panel(page)).toHaveAttribute("data-state", "ready");
    setFixtureJira("unauthorized");
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(panel(page).getByTestId("linked-issues-result")).toContainText(
      "Jira did not accept the credentials; no issues were loaded.",
    );
    await expect(panel(page).getByTestId("run-result")).toContainText(
      "The review finished",
    );
    await expect(
      page.locator('main article[data-source="ai"]:visible').first(),
    ).toBeVisible();
  });
});
