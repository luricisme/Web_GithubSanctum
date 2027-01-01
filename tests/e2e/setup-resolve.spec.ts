import { expect, test } from "./helpers/hydrated";
import { resetStack } from "./helpers/stack";

// Feature 009: the setting the flow adds to Setup, Repositories: the switch that pre-ticks "also resolve
// thread". The quick check of the same feature is gone (feature 015, FR-009).

test.beforeEach(async () => {
  await resetStack();
});
test.afterAll(async () => {
  await resetStack();
});

test("the also-resolve switch is off at first and stays on after a reload @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "lumen-works" }).click();
  await expect(
    page.getByText("Fetch linked Jira issues").first(),
  ).toBeVisible();
  await expect(page.getByText(/quick check/i)).toHaveCount(0);
  const toggle = page.getByLabel(/Pre-tick .also resolve thread. when I reply/);
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.reload();
  await expect(
    page.getByLabel(/Pre-tick .also resolve thread. when I reply/),
  ).toBeChecked();
});
