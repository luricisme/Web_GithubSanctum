import { expect, test, type Page } from "@playwright/test";
import { trackExternalRequests } from "./helpers/network";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 011, User Story 1: on a repository where "Fetch linked Jira issues" is on, a review loads the
// issues the PR names. The fixture stack answers Jira from canned data (src/server/issues/canned.ts); the
// PR's body names ABC-7, GHO-1 and FOR-2 (tests/fixtures/github, review target of lumen-works/web-app#1207).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const panel = (page: Page) => page.getByTestId("ai-run-panel");
const boxes = (page: Page) =>
  page.locator('main article[data-source="ai"]:visible');

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("a ticked repository shows the stage, then a review with a finding that names the issue", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedLinkedIssues" });
    const external = trackExternalRequests(page);
    await page.goto(F2);
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-progress")).toContainText(
      "Loading linked issues",
    );
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(boxes(page).first()).toBeVisible();
    await expect(boxes(page).first()).toContainText("ABC-7");
    expect(external).toEqual([]);
  });

  test("an unticked repository has no stage and no finding about an issue, and no issue is loaded", async ({
    page,
  }) => {
    await page.goto(F2);
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(panel(page)).not.toContainText("Loading linked issues");
    await expect(panel(page).getByTestId("linked-issues-result")).toHaveCount(
      0,
    );
    await expect(boxes(page).first()).toBeVisible();
    await expect(
      page.locator("main article[data-source=ai]", { hasText: "ABC-7" }),
    ).toHaveCount(0);
  });
});
