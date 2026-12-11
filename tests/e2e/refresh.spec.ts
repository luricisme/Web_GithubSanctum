import { expect, test, type Page } from "./helpers/hydrated";
import { fixtureLog, resetStack, setFixtureMode } from "./helpers/stack";

// Tests that change the shared database or the fixture GitHub. They run one at a time after the
// read-only tests (package.json "test:e2e") and put the stack back before each test.

const rows = (page: Page) =>
  page.getByRole("list", { name: "Pull requests" }).getByRole("listitem");

const userCalls = async () =>
  (await fixtureLog()).filter((r) => r.path === "/user").length;

test.beforeEach(async () => {
  await resetStack();
});

test("Refresh fetches once, shows Fetching… and then Updated, and a double press starts one run @stateful", async ({
  page,
}) => {
  await page.goto("/");
  const before = await userCalls();
  const refresh = page.getByRole("button", { name: /Refresh|Fetching/ });

  await refresh.dblclick();
  await expect(page.getByRole("status").first()).toContainText(
    "Updated just now",
    { timeout: 20_000 },
  );
  await expect(refresh).toHaveText("Refresh");
  expect(await userCalls()).toBe(before + 1);
  await expect(page.getByText(/Last fetched/)).toContainText(
    "10 Dec 2026, 08:00 UTC",
  );
  await expect(rows(page)).toHaveCount(13);
});

test("the fetch and the connection check only read from GitHub @stateful", async ({
  page,
}) => {
  await page.goto("/");
  await headerRefresh(page).click();
  await expect(page.getByRole("status").first()).toContainText(
    "Updated just now",
    { timeout: 20_000 },
  );
  await page.goto("/setup/connections");
  await expect(
    page.getByRole("region", { name: "GitHub", exact: true }),
  ).toContainText("Connected as");
  const log = await fixtureLog();
  expect(log.length).toBeGreaterThan(5);
  expect(log.filter((r) => r.blocked)).toEqual([]);
  for (const request of log) {
    expect(
      request.method === "GET" ||
        (request.method === "POST" && request.path === "/graphql"),
    ).toBe(true);
  }
});

const headerRefresh = (page: Page) =>
  page.locator("header").getByRole("button", { name: "Refresh" });

const notice = (page: Page, kind: string) =>
  page.locator(`[data-notice='${kind}']`);

test("a rejected token keeps the stored rows with an out-of-date notice and a Retry @stateful", async ({
  page,
}) => {
  await page.goto("/");
  const before = await rows(page).count();
  await setFixtureMode("unauthorized");
  await headerRefresh(page).click();

  await expect(notice(page, "out_of_date")).toBeVisible({ timeout: 20_000 });
  await expect(notice(page, "out_of_date")).toContainText(
    "Showing the fetch from 10 Dec 2026, 08:00 UTC.",
  );
  await expect(notice(page, "out_of_date")).toContainText(
    "GitHub did not accept your token.",
  );
  await expect(rows(page)).toHaveCount(before);

  await setFixtureMode("ok");
  await notice(page, "out_of_date")
    .getByRole("button", { name: "Retry" })
    .click();
  await expect(notice(page, "out_of_date")).toHaveCount(0, { timeout: 20_000 });
});

test("a rate limit disables Refresh until the time shown and is not retried on its own @stateful", async ({
  page,
}) => {
  await page.goto("/");
  await setFixtureMode("rate_limited");
  await headerRefresh(page).click();

  await expect(notice(page, "rate_limited")).toBeVisible({ timeout: 20_000 });
  await expect(notice(page, "rate_limited")).toContainText(
    "You can fetch again after",
  );
  const refresh = headerRefresh(page);
  await expect(refresh).toHaveAttribute("aria-disabled", "true");

  const calls = (await fixtureLog()).length;
  await refresh.click({ force: true });
  await page.waitForTimeout(3_000);
  expect((await fixtureLog()).length).toBe(calls);
});

test("organisations that need authorisation show the partial notice @stateful", async ({
  page,
}) => {
  await page.goto("/");
  await setFixtureMode("sso_partial");
  await headerRefresh(page).click();
  await expect(notice(page, "partial")).toBeVisible({ timeout: 20_000 });
  await expect(notice(page, "partial")).toContainText(
    "Some organisations could not be fetched:",
  );
  await expect(notice(page, "partial")).toContainText(
    "Authorise your token for them on GitHub.",
  );
  await expect(
    notice(page, "partial").getByRole("link", { name: "Open Connections" }),
  ).toHaveAttribute("href", "/setup/connections");
});

test("a stack that never fetched, with a rejected token, shows the not-connected state @stateful", async ({
  page,
}) => {
  await resetStack({ empty: true });
  await setFixtureMode("unauthorized");
  await page.goto("/");
  await headerRefresh(page).click();
  await expect(page.getByText("Not connected to GitHub yet")).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByRole("link", { name: "Go to Connections" }),
  ).toHaveAttribute("href", "/setup/connections");
});

test("a failed first fetch shows the reason and Retry, and Retry then fills the inbox @stateful", async ({
  page,
}) => {
  await resetStack({ empty: true });
  await setFixtureMode("server_error");
  await page.goto("/");
  await headerRefresh(page).click();
  await expect(page.getByText("Could not load pull requests")).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByText(/GitHub is having a problem right now/).first(),
  ).toBeVisible();

  await setFixtureMode("ok");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(rows(page).first()).toBeVisible({ timeout: 20_000 });
});
