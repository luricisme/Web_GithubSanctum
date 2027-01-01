import { expect, test, type Page } from "@playwright/test";
import { openRuleSets, openThreadStrip } from "./helpers/files";
import { fixtureAction, fixtureLog, resetStack } from "./helpers/stack";

// Feature 007, User Story 6: Self-review on my own PR (billing-api#482): the same run, but its findings
// are only for me and nothing on the page can send them.

const F1 = "/pr/lumen-works/billing-api/482?tab=files";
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

  test("my PR offers Self-review, with the same controls as a review, and findings marked only for me", async ({
    page,
  }) => {
    await page.goto(F1);
    await expect(
      panel(page).getByRole("button", { name: "Self-review" }),
    ).toBeEnabled();
    await expect(
      panel(page).getByRole("button", { name: "Review with AI" }),
    ).toHaveCount(0);
    for (const label of ["Model", /Instruction/])
      await expect(panel(page).getByLabel(label)).toBeVisible();
    const list = await openRuleSets(panel(page));
    await expect(
      list.getByRole("checkbox", { name: "Review conventions" }),
    ).toBeChecked();
    await page.keyboard.press("Escape");

    await panel(page).getByRole("button", { name: "Self-review" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(boxes(page).first()).toBeVisible();
    await expect(
      boxes(page).first().getByText("Only for me, never posted"),
    ).toBeVisible();
    await openThreadStrip(page);
    await expect(
      page.getByRole("heading", { name: /^Self-review \(\d+\)$/ }).first(),
    ).toBeVisible();
  });

  test("nothing on the page can send a finding: no Submit, no verdict, no add-a-comment", async ({
    page,
  }) => {
    await page.goto(F1);
    await panel(page).getByRole("button", { name: "Self-review" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("submit-review")).toHaveCount(0);
    await expect(
      page.getByRole("radio", { name: /Approve|Request changes/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Add a comment on line/ }),
    ).toHaveCount(0);
    // Feature 009 added Resolve with AI / Fix with AI on my own PR. It proposes changes to my code and never
    // sends a finding: it stays disabled until I tick something, and it writes nothing by itself.
    await expect(
      page.getByRole("button", { name: /Fix with AI|Resolve with AI/ }),
    ).toBeDisabled();
    for (const entry of await fixtureLog()) {
      const read =
        entry.method === "GET" ||
        (entry.method === "POST" && entry.path === "/graphql");
      expect(read, `${entry.method} ${entry.path}`).toBe(true);
    }
  });

  test("a finding can be dismissed with a reason and restored, and the dismissal survives a reload", async ({
    page,
  }) => {
    await page.goto(F1);
    await panel(page).getByRole("button", { name: "Self-review" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(boxes(page).first()).toBeVisible();
    const before = await boxes(page).count();
    expect(before).toBeGreaterThanOrEqual(1);

    const first = boxes(page).first();
    await first.getByRole("button", { name: "Dismiss" }).click();
    await first.getByRole("button", { name: "Not relevant" }).click();
    await expect(boxes(page)).toHaveCount(before - 1);
    await page.reload();
    await expect(boxes(page)).toHaveCount(before - 1);

    await openThreadStrip(page);
    const dismissed = page.locator('[data-testid="deleted-list"]:visible');
    await dismissed.locator("summary").click();
    await expect(dismissed).toContainText("Reason: Not relevant");
    await dismissed.getByRole("button", { name: "Restore" }).click();
    await expect(boxes(page)).toHaveCount(before);
  });
});
