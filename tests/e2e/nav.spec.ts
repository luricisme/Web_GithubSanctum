import { expect, test, type Page } from "@playwright/test";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 008, User Story 4: one slim bar on every page, with Inbox, Setup and the theme toggle.

const header = (page: Page) => page.getByRole("banner");
const nav = (page: Page) =>
  header(page).getByRole("navigation", { name: "Main" });

const PAGES: [string, string][] = [
  ["/", "Inbox"],
  ["/pr/lumen-works/billing-api/482", "Inbox"],
  ["/drafts", "Inbox"],
  ["/activity", "Activity"],
  ["/setup", "Setup"],
  ["/setup/models", "Setup"],
  ["/setup/rule-sets", "Setup"],
];

for (const [path, current] of PAGES)
  test(`${path}: the bar names the app, links Inbox and Setup, marks ${current} and has the toggle`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(header(page)).toContainText("GithubSanctum");
    await expect(header(page).locator("[data-app-mark] > *")).toHaveCount(3);
    await expect(nav(page).getByRole("link", { name: "Inbox" })).toBeVisible();
    await expect(nav(page).getByRole("link", { name: "Setup" })).toBeVisible();
    await expect(nav(page).getByRole("link", { name: /Drafts/ })).toHaveCount(
      0,
    );
    await expect(
      header(page).getByRole("button", { name: "Dark theme" }),
    ).toBeVisible();
    const here = nav(page).getByRole("link", { name: current });
    await expect(here).toHaveAttribute("aria-current", "page");
    expect(
      await here.evaluate((el) => getComputedStyle(el).textDecorationLine),
    ).toContain("underline");
    const other = nav(page).getByRole("link", {
      name: current === "Inbox" ? "Setup" : "Inbox",
    });
    await expect(other).not.toHaveAttribute("aria-current", "page");
  });

test("at 375px the bar is one row", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const ys = await header(page)
    .locator("a, button")
    .evaluateAll((els) =>
      els.map((el) => Math.round(el.getBoundingClientRect().top)),
    );
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(8);
});

test.describe("@stateful", () => {
  test.afterEach(async () => {
    await resetStack();
  });
  test("closed drafts stay reachable from the inbox header", async ({
    page,
  }) => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedClosedDraft" });
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: /Drafts of closed PRs \(\d+\)/ }),
    ).toHaveAttribute("href", "/drafts");
  });
});
