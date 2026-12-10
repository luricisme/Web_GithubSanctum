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

test("failed offers Retry and shows no figure; Retry only shows a notice", async ({
  page,
}) => {
  await page.goto("/?state=failed");
  await expect(page.locator("[data-hairline-figure]")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("status")).toContainText("Not available yet");
});

test("empty states with a later-feature action only show a notice", async ({
  page,
}) => {
  const cases: [string, string][] = [
    ["/?state=empty-none", "Refresh"],
    ["/?state=empty-hidden", "Choose repositories"],
    ["/?state=empty-unconnected", "Go to setup"],
  ];
  for (const [path, action] of cases) {
    await page.goto(path);
    await page
      .getByRole("button", { name: action, exact: true })
      .last()
      .click();
    await expect(page.getByRole("status")).toContainText("Not available yet");
  }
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
