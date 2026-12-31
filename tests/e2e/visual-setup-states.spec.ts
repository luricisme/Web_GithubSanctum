import { expect, test } from "./helpers/hydrated";
import {
  clearFixtureDesktop,
  clearFixtureJira,
  clearFixtureTools,
  fixtureAction,
  resetStack,
  setFixtureDesktop,
  setFixtureJira,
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
  clearFixtureJira();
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

// Feature 011: the Jira row of Connections (connected and not configured) and an opened owner of
// Repositories with its "Fetch linked Jira issues" checkboxes, one ticked.
test(
  "connections with the Jira row connected matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    clearFixtureJira();
    await page.goto("/setup/connections");
    await expect(
      page.getByRole("region", { name: "Jira", exact: true }),
    ).toContainText("Connected as Test Reviewer");
    await shot(page, "connections-jira-connected");
  },
);

test(
  "connections with the Jira row not configured matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    setFixtureJira("not_configured");
    await page.goto("/setup/connections");
    await expect(
      page.getByRole("region", { name: "Jira", exact: true }),
    ).toContainText("Not connected");
    // The path of the .env file depends on where the checkout is, and its length changes the line
    // wrapping, so the screenshot swaps in a fixed path instead of masking it.
    await page.evaluate(() => {
      const path = document.querySelector("li code.font-mono");
      if (path) path.textContent = "C:\\checkout\\.env";
    });
    await page.evaluate(() => document.fonts.ready);
    await shot(page, "connections-jira-not-configured");
    clearFixtureJira();
  },
);

// Feature 014: the key forms of the desktop app, with nothing saved and with everything saved.
for (const [name, keys] of [
  ["none-saved", {}],
  [
    "all-saved",
    {
      github: { token: "fixture-key-github" },
      jira: {
        baseUrl: "https://jira.example.invalid",
        email: "reviewer@example.invalid",
        apiToken: "fixture-key-jira",
      },
      zephyr: {
        baseUrl: "https://zephyr.example.invalid",
        accessKey: "fixture-key-access",
        secretKey: "fixture-key-secret",
      },
    },
  ],
] as const)
  test(
    `connections in the desktop app, ${name}, matches the approved baseline`,
    { tag: "@visual" },
    async ({ page }) => {
      await resetStack();
      setFixtureDesktop(keys);
      try {
        await page.goto("/setup/connections");
        await expect(page.locator("[data-connection-pending]")).toHaveCount(0);
        await expect(
          page.getByRole("region", { name: "Data folder" }),
        ).toBeVisible();
        await shot(page, `connections-desktop-${name}`);
      } finally {
        clearFixtureDesktop();
      }
    },
  );

test(
  "the schedule in the desktop app matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    setFixtureDesktop();
    try {
      await page.goto("/setup/schedule");
      await expect(page.getByText("Open the window at sign-in")).toBeVisible();
      await shot(page, "schedule-desktop");
    } finally {
      clearFixtureDesktop();
    }
  },
);

test(
  "repositories with the linked-issues checkboxes matches the approved baseline",
  { tag: "@visual" },
  async ({ page }) => {
    await resetStack();
    clearFixtureJira();
    await fixtureAction({ name: "seedLinkedIssues" });
    await page.goto("/setup/repositories");
    await page.getByRole("button", { name: "lumen-works" }).click();
    await expect(
      page.getByRole("checkbox", { name: "Fetch linked Jira issues" }).first(),
    ).toBeVisible();
    await shot(page, "repositories-linked-issues");
  },
);
