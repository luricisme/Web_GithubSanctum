import { expect, test, type Page } from "./helpers/hydrated";
import { trackExternalRequests } from "./helpers/network";
import { clearFixtureJira, resetStack, setFixtureJira } from "./helpers/stack";

// Feature 011, User Story 2: the Jira row of Connections and the per-repository checkbox of Repositories.
// The fixture stack answers Jira from canned data (src/server/issues/canned.ts); nothing real is contacted.

test.beforeEach(async () => {
  await resetStack();
  clearFixtureJira();
});
test.afterAll(async () => {
  await resetStack();
  clearFixtureJira();
});

const row = (page: Page) =>
  page.getByRole("region", { name: "Jira", exact: true });

test("the Jira row says who it is connected as @stateful", async ({ page }) => {
  await page.goto("/setup/connections");
  await expect(row(page)).toContainText("Connected as Test Reviewer");
  await expect(row(page)).toContainText("Zephyr test steps are included");
});

test("without Jira values the row names them and every checkbox is locked @stateful", async ({
  page,
}) => {
  setFixtureJira("not_configured");
  await page.goto("/setup/connections");
  await expect(row(page)).toContainText("Not connected");
  await expect(row(page)).toContainText(
    "JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN",
  );

  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "lumen-works" }).click();
  const first = page
    .getByRole("checkbox", { name: "Fetch linked Jira issues" })
    .first();
  await expect(first).toBeDisabled();
  await expect(first).not.toBeChecked();
  await expect(
    page.getByText("Connect Jira in Setup → Connections first."),
  ).toBeVisible();
  await expect(first).toHaveAttribute("aria-describedby", /jira-lock/);
});

test("a ticked repository stays ticked after a reload, and nothing leaves the machine @stateful", async ({
  page,
}) => {
  const external = trackExternalRequests(page);
  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "lumen-works" }).click();
  const first = page
    .getByRole("checkbox", { name: "Fetch linked Jira issues" })
    .first();
  await expect(first).toBeEnabled();
  await expect(first).not.toBeChecked();
  await first.click();
  await expect(first).toBeChecked();

  await page.reload();
  await page.getByRole("button", { name: "lumen-works" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Fetch linked Jira issues" }).first(),
  ).toBeChecked();
  expect(external).toEqual([]);
});

test("a tick made earlier is kept while the box is locked @stateful", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.getByRole("button", { name: "lumen-works" }).click();
  await page
    .getByRole("checkbox", { name: "Fetch linked Jira issues" })
    .first()
    .click();
  setFixtureJira("not_configured");
  await page.reload();
  await page.getByRole("button", { name: "lumen-works" }).click();
  const first = page
    .getByRole("checkbox", { name: "Fetch linked Jira issues" })
    .first();
  await expect(first).toBeDisabled();
  await expect(first).toBeChecked();
});
