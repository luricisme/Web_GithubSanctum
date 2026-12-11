import { expect, test, type Page } from "./helpers/hydrated";
import { resetStack, setFixtureMode } from "./helpers/stack";

// The Schedule section (specs/003-github-connection-inbox, User Story 3). The fetch time is stored,
// so these tests run one at a time after the read-only tests and start from a re-seeded database.

test.beforeEach(async () => {
  await resetStack();
});

test.afterAll(async () => {
  await resetStack();
});

const lastFetch = (page: Page) =>
  page
    .getByText("Last fetch", { exact: true })
    .locator("xpath=following-sibling::dd");

test("saving a fetch time shows the new next fetch and keeps it after a reload @stateful", async ({
  page,
}) => {
  await page.goto("/setup/schedule");
  await expect(
    page.getByRole("heading", { level: 1, name: "Schedule" }),
  ).toBeVisible();
  await expect(page.getByText(/^Next fetch: .*06:00\.$/)).toBeVisible();

  await page.getByLabel("Fetch time each day").fill("07:45");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await expect(page.getByText(/^Next fetch: .*07:45\.$/)).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Fetch time each day")).toHaveValue("07:45");
  await expect(page.getByText(/^Next fetch: .*07:45\.$/)).toBeVisible();
});

test("an empty time is rejected with a plain message and the stored time is kept @stateful", async ({
  page,
}) => {
  await page.goto("/setup/schedule");
  await page.getByLabel("Fetch time each day").fill("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("region", { name: "Schedule" }).getByRole("alert"),
  ).toContainText("24-hour format HH:MM");

  await page.reload();
  await expect(page.getByLabel("Fetch time each day")).toHaveValue("06:00");
});

test("the last fetch line follows a failed run and then a successful one @stateful", async ({
  page,
}) => {
  await page.goto("/");
  await setFixtureMode("rate_limited");
  await page.getByRole("button", { name: "Refresh" }).click();

  await page.goto("/setup/schedule");
  await expect(async () => {
    await page.reload();
    await expect(lastFetch(page)).toContainText("Failed on");
  }).toPass({ timeout: 20_000 });
  await expect(lastFetch(page)).toContainText("Refresh button");
  await expect(lastFetch(page)).toContainText(
    "GitHub's request limit is reached.",
  );

  await resetStack();
  await page.goto("/");
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.goto("/setup/schedule");
  await expect(async () => {
    await page.reload();
    await expect(lastFetch(page)).toContainText("Succeeded on");
  }).toPass({ timeout: 20_000 });
});

test("the switches say why they are disabled on this stack @stateful", async ({
  page,
}) => {
  await page.goto("/setup/schedule");
  const notify = page.getByRole("switch", {
    name: "Notify me after the daily fetch",
  });
  await expect(notify).toBeDisabled();
  await expect(notify).toHaveAccessibleDescription(
    /Disabled in this environment\.$/,
  );
  await expect(
    page.getByRole("button", { name: "Send a test notification" }),
  ).toBeDisabled();
  await expect(
    page.getByText("Disabled in this environment").first(),
  ).toBeVisible();
});
