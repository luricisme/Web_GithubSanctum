import { expect, test, type Page } from "@playwright/test";
import { fileList } from "./helpers/files";
import { fixtureLog, resetStack, setFixtureMode } from "./helpers/stack";

// US5 scenarios on F1 (lumen-works/billing-api#482), F4 (harbor-co/atlas#475, merged), F5
// (harbor-co/atlas#9999, not found) and F6 (harbor-co/atlas#5000, 300 files, not in the inbox):
// the page says honestly what it is showing, and why. The fixture clock is fixed and the fixture
// GitHub is made to fail with setFixtureMode; the stored copy exists once F1 has been opened live.

const F1 = "/pr/lumen-works/billing-api/482";
const F1_TITLE = "Add proration for mid-cycle plan changes";
const F2 = "/pr/lumen-works/web-app/1207";
const F4 = "/pr/harbor-co/atlas/475";
const F5 = "/pr/harbor-co/atlas/9999";
const F6 = "/pr/harbor-co/atlas/5000";

const refresh = (page: Page) =>
  page.locator("main").getByRole("button", { name: /^Refresh/ });
const storedNotice = (page: Page) => page.locator('[data-pr-notice="stored"]');
const tryAgain = (page: Page) =>
  storedNotice(page).getByRole("button", { name: /^Try again/ });
const state = (page: Page, kind: string) =>
  page.locator(`[data-pr-state="${kind}"]`);
const filesTab = (page: Page) =>
  page.getByRole("tab", { name: /^Files changed/ });
const detailRequests = async () =>
  (await fixtureLog()).filter((entry) => entry.operation === "PrDetail").length;

async function openLive(page: Page, address = F1) {
  await page.goto(address);
  await expect(page.getByText(/^Loaded \d{2}:\d{2}/)).toBeVisible();
}

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("shows when it was loaded, and Refresh reads GitHub once even when pressed twice", async ({
    page,
  }) => {
    await openLive(page);
    await expect(page.getByText(/^Loaded \d{2}:\d{2}/)).toHaveAttribute(
      "title",
      /UTC$/,
    );
    const before = await detailRequests();
    await refresh(page).dblclick();
    await expect(refresh(page)).toHaveText("Refresh", { timeout: 15_000 });
    expect(await detailRequests()).toBe(before + 1);
    await expect(page.getByText(/^Loaded \d{2}:\d{2}/)).toBeVisible();
  });

  test("shows the stored copy with its time and a notice when GitHub fails, and Try again recovers", async ({
    page,
  }) => {
    await openLive(page);
    await setFixtureMode("server_error");
    await page.reload();
    await expect(storedNotice(page)).toContainText(
      "GitHub is having a problem right now.",
    );
    await expect(storedNotice(page)).toContainText(
      /Showing what was loaded at .* UTC; it may be out of date\./,
    );
    await expect(
      page.getByRole("heading", { level: 1, name: F1_TITLE }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Description" }),
    ).toBeVisible();

    await setFixtureMode("ok");
    await tryAgain(page).click();
    await expect(storedNotice(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(refresh(page)).toBeVisible();
  });

  test("a rate limit shows when it ends, waits it out and does not retry on its own", async ({
    page,
  }) => {
    await openLive(page);
    await setFixtureMode("rate_limited");
    await page.reload();
    await expect(storedNotice(page)).toContainText(
      "GitHub's request limit is reached.",
    );
    await expect(storedNotice(page)).toContainText(
      /You can fetch again after .* UTC\./,
    );
    await expect(tryAgain(page)).toHaveAttribute("aria-disabled", "true");

    const before = (await fixtureLog()).length;
    await page.waitForTimeout(2_000);
    await tryAgain(page).click({ force: true });
    await page.waitForTimeout(500);
    expect((await fixtureLog()).length).toBe(before);
  });

  test("the first load with no stored copy says so and offers Try again", async ({
    page,
  }) => {
    await setFixtureMode("server_error");
    await page.goto(F1);
    await expect(state(page, "error")).toContainText(
      "GitHub is having a problem right now.",
    );
    await expect(
      state(page, "error").getByRole("button", { name: /^Try again/ }),
    ).toBeVisible();
    await expect(
      state(page, "error").getByRole("link", { name: "Back to inbox" }),
    ).toBeVisible();
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.locator('[data-pr-notice="stored"]')).toHaveCount(0);
  });

  test("a rejected token shows no stored copy", async ({ page }) => {
    await openLive(page);
    await setFixtureMode("unauthorized");
    await page.reload();
    await expect(state(page, "error")).toContainText(
      "GitHub did not accept your token.",
    );
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Description" })).toHaveCount(
      0,
    );
  });

  test("a part that cannot be read shows the partial notice above the content", async ({
    page,
  }) => {
    await setFixtureMode("sso_partial");
    await page.goto(F1);
    await expect(page.locator('[data-pr-notice="partial"]')).toContainText(
      "An organisation needs you to authorise your token first.",
    );
    await expect(
      page.getByRole("region", { name: "Description" }),
    ).toBeVisible();
  });

  test("two tabs show the same viewed mark after a reload", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const first = await context.newPage();
    await first.goto(`${F1}?tab=files`);
    const box = first.getByRole("checkbox", {
      name: "Viewed (local): src/proration/calc.ts",
    });
    await box.click();
    await expect(box).toBeChecked();

    const second = await context.newPage();
    await second.goto(`${F1}?tab=files`);
    await expect(
      second.getByRole("checkbox", {
        name: "Viewed (local): src/proration/calc.ts",
      }),
    ).toBeChecked();
    await context.close();
  });
});

test("a merged PR is no longer tracked: no content, links to GitHub and the inbox", async ({
  page,
}) => {
  await page.goto(F4);
  await expect(state(page, "not_tracked")).toContainText(
    "This pull request is merged or closed, so the app no longer tracks it.",
  );
  await expect(
    state(page, "not_tracked").getByRole("link", { name: "Open on GitHub" }),
  ).toHaveAttribute("href", /^https:\/\/github\.com\//);
  await expect(
    state(page, "not_tracked").getByRole("link", { name: "Back to inbox" }),
  ).toBeVisible();
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("a PR that cannot be found says so, and so does an address that is not a PR", async ({
  page,
}) => {
  await page.goto(F5);
  await expect(state(page, "error")).toContainText(
    "This pull request cannot be found, or your token cannot read it.",
  );
  await expect(page.getByRole("tab")).toHaveCount(0);

  await page.goto("/pr/x/y/z");
  await expect(state(page, "invalid_address")).toContainText(
    "This address is not a pull request.",
  );
});

// It changes nothing, but it measures time, so it runs with the stateful tests: one at a time.
test("@stateful a PR with 300 files has a usable file list in under 5 seconds, with large files closed and no marks", async ({
  page,
}) => {
  const started = Date.now();
  await page.goto(`${F6}?tab=files`);
  // The page is usable once the first file is on it; the list opens afterwards from its button.
  await expect(
    page.locator("details[data-file-path] summary").first(),
  ).toBeVisible();
  expect(Date.now() - started).toBeLessThan(5_000);
  await expect(await fileList(page)).toBeVisible();
  await expect(
    page.getByText(
      "This pull request is not in your inbox, so marks are not saved.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /^Viewed/ })).toHaveCount(0);
  // Only the files that start open are coloured: the colours of all 300 broke this budget (004 FR-031).
  const coloured = (files: string) =>
    page.locator(`details[data-file-path]${files} [class*="text-syntax-"]`);
  expect(await coloured("[open]").count()).toBeGreaterThan(0);
  await expect(coloured(":not([open])")).toHaveCount(0);
});

test("opening PR B right after PR A ends on B and never shows A", async ({
  page,
}) => {
  const aborted = page.goto(F1, { waitUntil: "commit" }).catch(() => null);
  await page.goto(F2);
  await aborted;
  await expect(page).toHaveURL(new RegExp(`${F2}$`));
  await expect(page.getByRole("heading", { level: 1 }).first()).not.toHaveText(
    F1_TITLE,
  );
  await page.waitForTimeout(1_000);
  await expect(page.getByText(F1_TITLE)).toHaveCount(0);
  await expect(filesTab(page)).toBeVisible();
});
