import { expect, test, type Page } from "@playwright/test";
import {
  clearFixtureJira,
  fixtureAction,
  resetStack,
  setFixtureJira,
} from "./helpers/stack";

// Feature 011, User Story 3: the keys line before a run, and what was loaded, which defects are open and what
// failed after it (specs/011-linked-issues/contracts/setup-and-panel.md).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const panel = (page: Page) => page.getByTestId("ai-run-panel");
const run = async (page: Page) => {
  await panel(page).getByRole("button", { name: "Review with AI" }).click();
  await expect(panel(page).getByTestId("run-result")).toBeVisible({
    timeout: 20_000,
  });
};

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    clearFixtureJira();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
    clearFixtureJira();
  });

  test("before any run the line lists the keys found, and nothing shows on an unticked repository", async ({
    page,
  }) => {
    await page.goto(F2);
    await expect(panel(page)).toHaveAttribute("data-state", "ready");
    await expect(page.getByTestId("linked-issues-line")).toHaveCount(0);

    await fixtureAction({ name: "seedLinkedIssues" });
    await page.goto(F2);
    await expect(page.getByTestId("linked-issues-line")).toHaveText(
      "Linked issues: ABC-7, GHO-1, FOR-2",
    );
  });

  test("after a run the panel lists loaded issues, the open defect and the failed key, hides the unknown one", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedLinkedIssues" });
    await page.goto(F2);
    await run(page);
    const result = panel(page).getByTestId("linked-issues-result");
    await expect(
      result.getByRole("heading", { name: "Linked issues loaded (3)" }),
    ).toBeVisible();
    const loaded = result.getByRole("list", { name: "Linked issues loaded" });
    await expect(loaded.getByRole("link", { name: "ABC-7" })).toHaveAttribute(
      "href",
      "https://jira.example.invalid/browse/ABC-7",
    );
    await expect(
      result.getByRole("list", { name: "Open defects" }),
    ).toContainText("AUTO-9 · Bug · Open · linked from ABC-7");
    await expect(
      result.getByRole("list", { name: "Issues not loaded" }),
    ).toContainText("FOR-2: not permitted");
    await expect(result).not.toContainText("GHO-1"); // unknown to Jira: not shown (FR-009)
  });

  test("no control to edit keys or to switch the feature for one run exists in the panel", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedLinkedIssues" });
    await page.goto(F2);
    await expect(page.getByTestId("linked-issues-line")).toBeVisible();
    await expect(panel(page).getByRole("textbox")).toHaveCount(1); // the instruction only
    await expect(panel(page).getByRole("switch")).toHaveCount(0);
    await expect(
      panel(page).getByRole("checkbox", { name: /issue|jira|linked/i }),
    ).toHaveCount(0);
  });

  test("with Jira unset the line is gone even on a ticked repository", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedLinkedIssues" });
    setFixtureJira("not_configured");
    await page.goto(F2);
    await expect(panel(page)).toHaveAttribute("data-state", "ready");
    await expect(page.getByTestId("linked-issues-line")).toHaveCount(0);
  });
});
