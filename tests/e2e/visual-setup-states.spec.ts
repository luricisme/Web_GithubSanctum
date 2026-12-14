import { expect, test } from "./helpers/hydrated";
import {
  clearFixtureTools,
  resetStack,
  setFixtureTools,
} from "./helpers/stack";

// Baselines of the states of the Rule sets and Models sections that the plain page shots of
// visual.spec.ts do not reach (specs/006-setup-rules-models). Light theme; they change only through
// `npm run test:visual:update` (pinned image).

test.beforeEach(async () => {
  clearFixtureTools();
});
test.afterAll(async () => {
  clearFixtureTools();
  await resetStack();
});

async function shot(page: import("@playwright/test").Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

test(
  "rule sets empty state matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack({ empty: true });
    await page.goto("/setup/rule-sets");
    // The figure is a still frame under reduced motion, so the shot is stable.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "No rule sets yet" }),
    ).toBeVisible();
    await shot(page, "rule-sets-empty");
  },
);

test(
  "effective rules preview matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    await page.goto("/setup/rule-sets");
    await page.getByLabel("Or type owner/name").fill("lumen-works/billing-api");
    await page.getByRole("button", { name: "Show rules" }).click();
    await expect(
      page.locator('[data-preview="lumen-works/billing-api"]'),
    ).toBeVisible();
    await shot(page, "rule-sets-preview");
  },
);

test(
  "models with a flagged model matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    await page.goto("/setup/models");
    await expect(
      page.locator('[data-model="claude-sonnet-5.5"]'),
    ).toBeVisible();
    await page
      .getByRole("checkbox", { name: "Show Claude Haiku 4.5 in the run panel" })
      .click();
    await page
      .getByLabel("Default model for Review")
      .selectOption({ label: "Claude Haiku 4.5" });
    await expect(
      page.getByRole("button", { name: "Read again" }),
    ).toBeEnabled();
    setFixtureTools({
      "copilot-models": {
        stdout: JSON.stringify({
          models: {
            availableModels: [
              {
                modelId: "claude-sonnet-5.5",
                name: "Claude Sonnet 5.5",
                description: "Balanced",
                _meta: { copilotUsage: "1x", copilotEnablement: "enabled" },
              },
            ],
            currentModelId: "claude-sonnet-5.5",
          },
        }),
      },
    });
    await page.getByRole("button", { name: "Read again" }).click();
    await expect(page.locator('[data-model="claude-haiku-4.5"]')).toContainText(
      "No longer offered by Copilot",
    );
    await expect(
      page.getByRole("button", { name: "Read again" }),
    ).toBeEnabled();
    await shot(page, "models-flagged");
  },
);

test(
  "models when Copilot cannot be read matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    await page.goto("/setup/models");
    await expect(
      page.locator('[data-model="claude-sonnet-5.5"]'),
    ).toBeVisible();
    setFixtureTools({ "copilot-models": { exitCode: 1, stderr: "x" } });
    await page.getByRole("button", { name: "Read again" }).click();
    await expect(
      page.getByRole("link", { name: "Open Connections" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Read again" }),
    ).toBeEnabled();
    await shot(page, "models-failure");
  },
);
