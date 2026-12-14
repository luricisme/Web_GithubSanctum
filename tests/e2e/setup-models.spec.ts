import { expect, test, type Page } from "./helpers/hydrated";
import {
  clearFixtureTools,
  resetStack,
  setFixtureTools,
} from "./helpers/stack";

// The Models section (specs/006-setup-rules-models, User Story 2) on the fixture stack, where
// "Copilot" is the canned `copilot-models` entry of tests/support/fixture-tools.json. The tests
// change the stored choices, so they run one at a time and start from a re-seeded database.

test.beforeEach(async () => {
  clearFixtureTools();
  await resetStack();
});
test.afterAll(async () => {
  clearFixtureTools();
  await resetStack();
});

const row = (page: Page, id: string) => page.locator(`[data-model="${id}"]`);
const tick = (page: Page, name: string) =>
  page.getByRole("checkbox", { name: `Show ${name} in the run panel` });
const status = (page: Page) => page.getByRole("status").first();

async function open(page: Page) {
  await page.goto("/setup/models");
  await expect(row(page, "claude-sonnet-5.5")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read again" })).toBeEnabled();
}

test("shows the models Copilot offers, once each, labelled @stateful", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator("[data-model='auto']")).toHaveCount(1);
  await expect(row(page, "auto")).toContainText("auto");
  await expect(row(page, "claude-opus-5.5")).toContainText("15x");
  await expect(
    row(page, "ollama-http-127.0.0.1-11434/test-model"),
  ).toContainText("custom provider");
  await expect(row(page, "gpt-test-off")).toContainText(
    "Not enabled for your account",
  );
  await expect(tick(page, "GPT Test")).toBeDisabled();
  await expect(
    page.getByText(
      "1 model was left out because its name cannot be used safely.",
    ),
  ).toBeVisible();
  await expect(status(page)).toContainText("Read");
});

test("ticks models, sets two defaults, and keeps them after a reload @stateful", async ({
  page,
}) => {
  await open(page);
  await expect(
    page.getByText("Review and Resolve cannot run yet: choose both defaults."),
  ).toBeVisible();

  await tick(page, "Claude Sonnet 5.5").click();
  await tick(page, "Claude Haiku 4.5").click();
  await expect(tick(page, "Claude Haiku 4.5")).toBeChecked();
  await page
    .getByLabel("Default model for Review")
    .selectOption("claude-sonnet-5.5");
  await page
    .getByLabel("Default model for Resolve")
    .selectOption("claude-haiku-4.5");
  await expect(
    page.getByText("Review and Resolve cannot run yet: choose both defaults."),
  ).toHaveCount(0);

  await open(page);
  await expect(tick(page, "Claude Sonnet 5.5")).toBeChecked();
  await expect(tick(page, "Claude Opus 5.5")).not.toBeChecked();
  await expect(page.getByLabel("Default model for Review")).toHaveValue(
    "claude-sonnet-5.5",
  );
  await expect(page.getByLabel("Default model for Resolve")).toHaveValue(
    "claude-haiku-4.5",
  );
});

test("refuses to untick a default and offers only ticked models as defaults @stateful", async ({
  page,
}) => {
  await open(page);
  await tick(page, "Claude Sonnet 5.5").click();
  await page
    .getByLabel("Default model for Review")
    .selectOption("claude-sonnet-5.5");
  const options = await page
    .getByLabel("Default model for Review")
    .locator("option")
    .allTextContents();
  expect(options).toEqual(["Choose a model…", "Claude Sonnet 5.5"]);

  await tick(page, "Claude Sonnet 5.5").click();
  await expect(
    page.getByText("The Review default must be one of the ticked models."),
  ).toBeVisible();
  await expect(tick(page, "Claude Sonnet 5.5")).toBeChecked();
});

test("suggests Copilot's current model in one click, never saving it on its own @stateful", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByLabel("Default model for Review")).toHaveValue("");
  await page
    .getByRole("button", { name: "Use Claude Sonnet 5.5 for both" })
    .click();
  await expect(page.getByLabel("Default model for Review")).toHaveValue(
    "claude-sonnet-5.5",
  );
  await expect(page.getByLabel("Default model for Resolve")).toHaveValue(
    "claude-sonnet-5.5",
  );
  await expect(tick(page, "Claude Sonnet 5.5")).toBeChecked();
});

test("flags a ticked model Copilot no longer offers and keeps the choices @stateful", async ({
  page,
}) => {
  await open(page);
  await tick(page, "Claude Sonnet 5.5").click();
  await tick(page, "Claude Haiku 4.5").click();
  await page
    .getByLabel("Default model for Review")
    .selectOption("claude-sonnet-5.5");
  await page
    .getByLabel("Default model for Resolve")
    .selectOption("claude-haiku-4.5");

  // Copilot now offers only Sonnet.
  const list = {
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
  };
  setFixtureTools({ "copilot-models": { stdout: JSON.stringify(list) } });
  await page.getByRole("button", { name: "Read again" }).click();

  await expect(row(page, "claude-haiku-4.5")).toContainText(
    "No longer offered by Copilot",
  );
  await expect(tick(page, "claude-haiku-4.5")).toBeChecked();
  const resolve = page.getByLabel("Default model for Resolve");
  await expect(resolve).toHaveValue("claude-haiku-4.5");
  await expect(resolve.locator("option:checked")).toContainText(
    "no longer offered",
  );
  await expect(
    page.getByText("Review and Resolve cannot run yet: choose both defaults."),
  ).toBeVisible();
});

test("a failing read shows the reason with a link to Connections and keeps the last list @stateful", async ({
  page,
}) => {
  await open(page);
  await tick(page, "Claude Sonnet 5.5").click();
  setFixtureTools({ "copilot-models": { exitCode: 1, stderr: "boom" } });
  await page.getByRole("button", { name: "Read again" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Open Connections" });
  await expect(alert).toBeVisible();
  await expect(
    alert.getByRole("link", { name: "Open Connections" }),
  ).toHaveAttribute("href", "/setup/connections");
  await expect(alert).toContainText(
    "The last list that was read is shown below.",
  );
  await expect(tick(page, "Claude Sonnet 5.5")).toBeChecked();
});

test("with no list ever read the section explains why there is nothing to tick @stateful", async ({
  page,
}) => {
  setFixtureTools({ "copilot-models": { exitCode: 1, stderr: "x" } });
  await page.goto("/setup/models");
  await expect(
    page.getByText(
      "No models to show yet. Read again once Copilot CLI is installed and signed in.",
    ),
  ).toBeVisible();
  await expect(page.getByLabel("Default model for Review")).toBeDisabled();
});
