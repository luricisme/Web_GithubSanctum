import { expect, test, type Page } from "@playwright/test";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 007, User Story 7: Save as rule on a comment box, reusing the Setup rule form.

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const box = (page: Page, source: string) =>
  page.locator(`main article[data-source="${source}"]:visible`).first();
const dialog = (page: Page) => page.getByTestId("save-as-rule");

test.describe("@stateful", () => {
  test.beforeEach(async ({ page }) => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedReviewDraft" });
    await page.goto(F2);
    await expect(box(page, "ai")).toBeVisible();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("an AI finding opens the rule form prefilled; saving adds the rule and leaves the comment as it was", async ({
    page,
  }) => {
    const text = await box(page, "ai").locator("p.text-ink").innerText();
    await box(page, "ai").getByRole("button", { name: "Save as rule" }).click();
    await expect(dialog(page).getByLabel("Rule set")).toHaveValue("1");
    await dialog(page).getByRole("button", { name: "Continue" }).click();

    await expect(dialog(page).getByLabel("Title")).toHaveValue(
      "This name says nothing about what it holds.",
    );
    await expect(dialog(page).getByLabel("Default severity")).toHaveValue(
      "major",
    );
    await expect(dialog(page).getByLabel(/Why it matters/)).toHaveValue(text);
    await dialog(page).getByLabel("Title").fill("Names say what a value holds");
    await dialog(page).getByRole("button", { name: "Add rule" }).click();
    await expect(dialog(page)).toContainText(
      "The rule was added to Review conventions",
    );
    await expect(dialog(page)).toContainText("Your comment is unchanged");
    await dialog(page)
      .getByRole("button", { name: "Close", exact: true })
      .first()
      .click();
    await expect(box(page, "ai")).toContainText(text);

    await page.goto("/setup/rule-sets/1");
    await expect(page.getByText("Names say what a value holds")).toBeVisible();
  });

  test("my own comment has no severity to start from, so the form asks for one, naming the field", async ({
    page,
  }) => {
    await box(page, "mine")
      .getByRole("button", { name: "Save as rule" })
      .click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await expect(dialog(page).getByLabel("Default severity")).toHaveValue("");
    await dialog(page).getByRole("button", { name: "Add rule" }).click();
    await expect(dialog(page).getByText(/Fix the marked fields/)).toBeVisible();
    await dialog(page).getByLabel("Default severity").selectOption("nit");
    await dialog(page).getByRole("button", { name: "Add rule" }).click();
    await expect(dialog(page)).toContainText("The rule was added");
  });

  test("a comment imported from GitHub can become a rule too, in a new rule set", async ({
    page,
  }) => {
    await box(page, "github_pending")
      .getByRole("button", { name: "Save as rule" })
      .click();
    await dialog(page).getByLabel("Rule set").selectOption("new");
    await dialog(page)
      .getByLabel("Name of the new rule set")
      .fill("From my reviews");
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await expect(dialog(page)).toContainText("From my reviews");
    await dialog(page).getByLabel("Default severity").selectOption("minor");
    await dialog(page).getByRole("button", { name: "Add rule" }).click();
    await expect(dialog(page)).toContainText(
      "The rule was added to From my reviews",
    );
  });

  test("closing without saving creates nothing", async ({ page }) => {
    await box(page, "ai").getByRole("button", { name: "Save as rule" }).click();
    await dialog(page).getByRole("button", { name: "Continue" }).click();
    await dialog(page)
      .getByRole("button", { name: "Close without saving" })
      .click();
    await expect(dialog(page)).toHaveCount(0);
    await page.goto("/setup/rule-sets/1");
    await expect(
      page.getByText("Name things for what they hold"),
    ).toBeVisible();
    await expect(
      page.getByText("This name says nothing about what it holds."),
    ).toHaveCount(0);
  });
});
