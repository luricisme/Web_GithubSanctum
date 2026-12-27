import { expect, test, type Page } from "@playwright/test";
import { fixtureAction, fixtureWrites, resetStack } from "./helpers/stack";

// Feature 009, User Story 1: tick comments, ask, and decide on each proposal where the comment lives. On F1
// (billing-api#482, a PR I wrote) with the canned Resolve run of the fixture stack: the first ticked target
// gets a change, the second a "no change needed" answer. Nothing is written to GitHub by any of it.

const F1 = "/pr/lumen-works/billing-api/482?tab=files";
const panel = (page: Page) => page.getByTestId("resolve-panel");
const boxes = (page: Page) =>
  page.locator('main [data-testid="proposal-box"]:visible');
// The tick on each unresolved thread box in the diff (the side panel has a second copy of each).
const targets = (page: Page) =>
  page.locator('[data-thread-id] [data-testid="resolve-target"]');

async function ready(page: Page) {
  await page.goto(F1);
  await expect(panel(page)).toBeVisible();
  await expect(page.getByTestId("resolve-count")).toBeVisible();
}

async function tickTwoAndRun(page: Page) {
  // The first two ticks of the side panel are the first two unresolved threads.
  await targets(page).nth(0).click();
  await targets(page).nth(1).click();
  await expect(page.getByTestId("resolve-count")).toContainText("2 of 20");
  await page.getByTestId("resolve-start").click();
  await expect(page.getByTestId("resolve-progress")).toBeVisible();
  await expect(boxes(page).first()).toBeVisible({ timeout: 20_000 });
}

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("the button waits for a ticked comment and says how many are ticked", async ({
    page,
  }) => {
    await ready(page);
    await expect(page.getByTestId("resolve-start")).toBeDisabled();
    await expect(page.getByTestId("resolve-count")).toContainText("0 of 20");
    await targets(page).first().click();
    await expect(page.getByTestId("resolve-start")).toBeEnabled();
    await expect(page.getByTestId("resolve-count")).toContainText("1 of 20");
  });

  test("a run shows its stage, then a proposal in each ticked thread's box, and writes nothing", async ({
    page,
  }) => {
    await ready(page);
    await tickTwoAndRun(page);
    await expect(boxes(page)).toHaveCount(2);
    const change = boxes(page).nth(0);
    await expect(change.getByText("AI proposal")).toBeVisible();
    await expect(change).toContainText("canned fix for the fixture stack");
    const noChange = boxes(page).nth(1);
    await expect(noChange).toContainText("No code change proposed");
    await expect(noChange.locator("pre")).toHaveCount(0);
    expect(await fixtureWrites()).toEqual([]);
  });

  test("approve, reject, undo and regenerate each change only their own box", async ({
    page,
  }) => {
    await ready(page);
    await tickTwoAndRun(page);
    const [first, second] = [boxes(page).nth(0), boxes(page).nth(1)];
    await first.getByRole("button", { name: "Approve" }).click();
    await expect(first).toHaveAttribute("data-proposal-state", "approved");
    await expect(second).toHaveAttribute("data-proposal-state", "proposed");
    await second.getByRole("button", { name: "Reject" }).click();
    await expect(second).toHaveAttribute("data-proposal-state", "rejected");
    await second.getByRole("button", { name: "Undo" }).click();
    await expect(second).toHaveAttribute("data-proposal-state", "proposed");
    await first.getByRole("button", { name: "Regenerate" }).click();
    await first
      .getByLabel("Extra instructions (optional)")
      .fill("keep the name");
    await first.getByRole("button", { name: "Ask again" }).click();
    await expect(page.getByTestId("resolve-progress")).toBeVisible();
    await expect(boxes(page).first()).toHaveAttribute(
      "data-proposal-state",
      "proposed",
      { timeout: 20_000 },
    );
    await expect(second).toHaveAttribute("data-proposal-state", "proposed");
    expect(await fixtureWrites()).toEqual([]);
  });

  test("the proposals are still there after a reload", async ({ page }) => {
    await ready(page);
    await tickTwoAndRun(page);
    await boxes(page).first().getByRole("button", { name: "Approve" }).click();
    await page.reload();
    await expect(panel(page)).toBeVisible();
    await expect(boxes(page)).toHaveCount(2, { timeout: 15_000 });
    await expect(boxes(page).first()).toHaveAttribute(
      "data-proposal-state",
      "approved",
    );
  });

  test("an edited diff is checked and then kept; a bad one is refused", async ({
    page,
  }) => {
    await ready(page);
    await tickTwoAndRun(page);
    const first = boxes(page).first();
    await first.getByRole("button", { name: "Edit diff" }).click();
    const field = first.getByLabel("Diff to apply");
    await field.fill("this is not a diff");
    await first.getByRole("button", { name: "Save diff" }).click();
    await expect(first.getByRole("alert")).toContainText("does not apply");
    await field.fill(
      (await field.inputValue()).replace(
        "this is not a diff",
        "diff --git a/x b/x\n+changed by hand",
      ),
    );
    await first.getByRole("button", { name: "Save diff" }).click();
    await expect(first.getByText("Edited by you")).toBeVisible();
  });

  test("a PR from someone else has no Resolve with AI", async ({ page }) => {
    await page.goto("/pr/lumen-works/web-app/1207?tab=files");
    await expect(page.getByTestId("ai-run-panel")).toBeVisible();
    await expect(page.getByTestId("resolve-panel")).toHaveCount(0);
    await expect(targets(page)).toHaveCount(0);
  });
});
