import { expect, test, type Page } from "./helpers/hydrated";
import { trackExternalRequests } from "./helpers/network";
import { VIEWS } from "./helpers/views";

// The reason each view must state, in plain words (contracts/inbox-states.md).
const REASON: Record<string, string | RegExp> = {
  ready: "Add proration for mid-cycle plan changes",
  loading: "Loading pull requests",
  "empty-none": "No open pull requests",
  "empty-hidden": "No repositories selected",
  "empty-unconnected": "Not connected to GitHub yet",
  "empty-no-match": "No pull requests match",
  failed: "Could not load pull requests",
  "service-down": "The local service is not running",
  "notice-out-of-date":
    /The latest fetch failed\. GitHub could not be reached\./,
  "notice-partial": /Some organisations could not be fetched: acme, globex\./,
  "notice-rate-limited":
    /GitHub's request limit is reached\. You can fetch again after/,
};

const rows = (page: Page) =>
  page.getByRole("list", { name: "Pull requests" }).getByRole("listitem");

for (const view of VIEWS) {
  test(`${view.path} renders the ${view.name} state`, async ({ page }) => {
    const external = trackExternalRequests(page);
    const response = await page.goto(view.path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByText(REASON[view.name]).first()).toBeVisible();
    await expect(page.locator("[data-hairline-figure]")).toHaveCount(
      view.figures,
    );
    // Every state keeps the header and the tabs.
    await expect(page.getByRole("tab", { name: "My PRs" })).toBeVisible();
    expect(external).toEqual([]);
  });
}

test("an unknown or repeated state value falls back to the ready inbox", async ({
  page,
}) => {
  for (const path of [
    "/?state=nope",
    "/?state=loading&state=failed",
    "/?state=Loading",
  ]) {
    await page.goto(path);
    await expect(rows(page).first()).toBeVisible();
  }
});

test("empty-no-match is also reached by a search with no result, and Clear filters restores the list", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("searchbox", { name: /Search/ })
    .fill("no such pull request");
  await expect(page.getByText("No pull requests match")).toBeVisible();
  await expect(page.locator("[data-hairline-figure]")).toHaveCount(1);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(rows(page)).toHaveCount(13);
  await expect(page.getByRole("searchbox", { name: /Search/ })).toHaveValue("");
});

test("failed offers Retry and shows no figure", async ({ page }) => {
  await page.goto("/?state=failed");
  await expect(page.locator("[data-hairline-figure]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("each state's next step is a real action", async ({ page }) => {
  await page.goto("/?state=empty-unconnected");
  await expect(
    page.getByRole("link", { name: "Go to Connections" }),
  ).toHaveAttribute("href", "/setup/connections");

  await page.goto("/?state=empty-hidden");
  await expect(
    page.getByRole("link", { name: "Choose repositories" }),
  ).toHaveAttribute("href", "/setup/repositories");

  await page.goto("/?state=empty-none");
  await expect(
    page.getByRole("button", { name: "Refresh" }).last(),
  ).toBeVisible();
  const github = page.getByRole("link", { name: "Open GitHub" });
  await expect(github).toHaveAttribute("href", "https://github.com/pulls");
  await expect(github).toHaveAttribute("target", "_blank");
  await expect(github).toHaveAttribute("rel", /noopener/);
});

test("service-down names what is missing and links to the Schedule section, with no secrets", async ({
  page,
}) => {
  await page.goto("/?state=service-down");
  await expect(
    page.getByText("The local service is not running"),
  ).toBeVisible();
  await expect(page.getByText(/\.env file is missing/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Show how to start" }),
  ).toHaveAttribute("href", "/setup/schedule");
  await expect(page.locator("[data-hairline-figure]")).toHaveCount(0);
  const text = await page.content();
  expect(text).not.toMatch(/postgres(ql)?:\/\//);
  expect(text).not.toMatch(/\n\s+at \S+ \(/);
});

test("the notice views keep the rows and say what is wrong in words", async ({
  page,
}) => {
  await page.goto("/?notice=out_of_date");
  await expect(rows(page).first()).toBeVisible();
  const notice = page.locator("[data-notice='out_of_date']");
  await expect(notice).toContainText("Showing the fetch from");
  await expect(notice.getByRole("button", { name: "Retry" })).toBeVisible();

  await page.goto("/?notice=partial");
  await expect(
    page
      .locator("[data-notice='partial']")
      .getByRole("link", { name: "Open Connections" }),
  ).toHaveAttribute("href", "/setup/connections");

  await page.goto("/?notice=rate_limited");
  await expect(page.locator("[data-notice='rate_limited']")).toContainText(
    "You can fetch again after",
  );
  await expect(page.getByRole("button", { name: "Refresh" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
});

test("an unknown notice value shows no notice", async ({ page }) => {
  await page.goto("/?notice=nope");
  await expect(page.locator("[data-notice]")).toHaveCount(0);
});

test("loading is a busy list whose rows reserve the final layout (FR-020)", async ({
  page,
}) => {
  await page.goto("/");
  const ready = await page
    .getByRole("list", { name: "Pull requests" })
    .boundingBox();
  const readyRow = await rows(page).first().boundingBox();

  await page.goto("/?state=loading");
  const list = page.locator('[aria-busy="true"]');
  await expect(list).toHaveCount(1);
  const loading = await list.boundingBox();
  const loadingRow = await list.locator("li").first().boundingBox();

  // Same position under the header, tabs and toolbar, so nothing moves when rows arrive.
  expect(loading!.y).toBeCloseTo(ready!.y, 0);
  expect(loading!.x).toBeCloseTo(ready!.x, 0);
  expect(loading!.width).toBeCloseTo(ready!.width, 0);
  // At desktop width a row has one fixed height; narrower widths reflow by content.
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    expect(loadingRow!.height).toBeCloseTo(readyRow!.height, 0);
  }
  await expect(list.locator("li")).not.toHaveCount(0);
});
