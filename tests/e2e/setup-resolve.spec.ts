import { expect, test } from "./helpers/hydrated";
import { resetStack } from "./helpers/stack";

// Feature 009: the two settings the flow adds to Setup, Repositories: the quick check command of a repository
// and the switch that pre-ticks "also resolve thread". A command that needs a shell is refused with the reason.

test.beforeEach(async () => {
  await resetStack();
});
test.afterAll(async () => {
  await resetStack();
});

test("a quick check that needs a shell is refused with the reason, a program is saved and survives a reload @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "lumen-works" }).click();
  const field = page.locator("details", { hasText: "Quick check" }).first();
  await field.locator("summary").click();
  const input = field.getByRole("textbox");
  await input.fill("npm test && npm run lint");
  await field.getByRole("button", { name: "Save" }).click();
  await expect(field.getByRole("alert")).toContainText("shell syntax");
  await input.fill("node scripts/check.mjs --fast");
  await field.getByRole("button", { name: "Save" }).click();
  await expect(field.getByRole("status")).toContainText("Saved");

  await page.reload();
  await page.getByRole("button", { name: "lumen-works" }).click();
  const again = page.locator("details", { hasText: "Quick check" }).first();
  await expect(again.locator("summary")).toContainText("Quick check: set");
  await again.locator("summary").click();
  await expect(again.getByRole("textbox")).toHaveValue(
    "node scripts/check.mjs --fast",
  );
  await again.getByRole("button", { name: "Clear" }).click();
  await expect(again.getByRole("status")).toContainText("Cleared");
});

test("the also-resolve switch is off at first and stays on after a reload @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  const toggle = page.getByLabel(/Pre-tick .also resolve thread. when I reply/);
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.reload();
  await expect(
    page.getByLabel(/Pre-tick .also resolve thread. when I reply/),
  ).toBeChecked();
});
