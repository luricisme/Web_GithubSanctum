import { expect, test } from "./helpers/hydrated";
import {
  clearFixtureDesktop,
  fixtureAction,
  resetStack,
  setFixtureDesktop,
} from "./helpers/stack";
import { PR_VIEWS, VIEWS } from "./helpers/views";

const WIDTHS = [320, 375, 768, 1280];

// Widths are set here, so one project is enough.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "w1280", "sets its own widths");
});

for (const width of WIDTHS) {
  test(`no horizontal scroll at ${width}px on every view (FR-023)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const view of [...VIEWS, ...PR_VIEWS]) {
      await page.goto(view.path);
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
      expect(overflow, `${view.path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}

test("no horizontal scroll on the key forms at any width @stateful", async ({
  page,
}) => {
  setFixtureDesktop();
  try {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/welcome", "/setup/connections"]) {
        await page.goto(path);
        await expect(page.getByLabel("GitHub token")).toBeVisible();
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    }
  } finally {
    clearFixtureDesktop();
  }
});

test("at 375px each row still shows repository, number, title, CI and review (SC-004)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const row = page
    .getByRole("list", { name: "Pull requests" })
    .getByRole("listitem")
    .first();
  await expect(row.getByRole("link").first()).toBeVisible();
  await expect(
    row.getByText("lumen-works/billing-api", { exact: true }),
  ).toBeVisible();
  await expect(row.getByText("#482", { exact: true })).toBeVisible();
  await expect(row.getByText("Failing")).toBeVisible();
  await expect(row.getByText("Changes requested")).toBeVisible();
});

test("no horizontal scroll with the thread panel open, before and after a jump", async ({
  page,
}) => {
  for (const width of [320, 375, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/pr/lumen-works/billing-api/482");
    const summary = page.getByText(/^Threads and comments \(\d+\)$/);
    if (await summary.isVisible()) await summary.click();
    await page.getByRole("button", { name: "All", exact: true }).click();
    const overflow = () =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
      );
    expect(await overflow(), `panel open at ${width}px`).toBeLessThanOrEqual(0);
    await page
      .getByRole("button", { name: /src\/billing\/plan-change\.ts:24 / })
      .click();
    expect(await overflow(), `after a jump at ${width}px`).toBeLessThanOrEqual(
      0,
    );
  }
});

// Feature 007: the run panel, the draft boxes, the composer and both dialogs fit at every width: nothing
// scrolls sideways (the code area scrolls inside its own box) and the dialogs stay inside the viewport.
test.describe("@stateful the review at every width", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedReviewDraft" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  for (const width of [375, 768, 1280]) {
    test(`the panel, a draft and the dialogs fit at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      const overflow = () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
      await page.goto("/pr/lumen-works/web-app/1207?tab=files");
      await expect(page.getByTestId("ai-run-panel")).toHaveAttribute(
        "data-state",
        "ready",
      );
      await expect(
        page.locator("main article[data-source]").first(),
      ).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);

      await page.getByTestId("submit-review").click();
      const dialog = page.getByTestId("submit-dialog");
      await expect(dialog.getByText(/Comments to post/)).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(await overflow()).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");

      await page.getByTestId("shortcut-help").click();
      const list = await page.getByTestId("shortcut-list").boundingBox();
      expect(list!.x + list!.width).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");

      await page
        .getByRole("region", { name: "Changes in src/checkout/schema.ts" })
        .getByRole("button", { name: "Add a comment on line 3" })
        .click();
      await expect(page.getByTestId("composer")).toBeVisible();
      expect(await overflow()).toBeLessThanOrEqual(0);
    });
  }
});

// Feature 011: the keys line, the result of a run and the Setup rows of the Jira feature never make the page
// scroll sideways.
test.describe("@stateful linked issues at every width", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedLinkedIssues" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  for (const width of WIDTHS) {
    test(`no horizontal scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const overflow = () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
      await page.goto("/setup/connections");
      expect(await overflow(), `connections at ${width}px`).toBeLessThanOrEqual(
        0,
      );
      await page.goto("/setup/repositories");
      await page.getByRole("button", { name: "lumen-works" }).click();
      expect(
        await overflow(),
        `repositories at ${width}px`,
      ).toBeLessThanOrEqual(0);

      await page.goto("/pr/lumen-works/web-app/1207?tab=files");
      await expect(page.getByTestId("linked-issues-line")).toBeVisible();
      expect(await overflow(), `keys line at ${width}px`).toBeLessThanOrEqual(
        0,
      );
      await page
        .getByTestId("ai-run-panel")
        .getByRole("button", { name: "Review with AI" })
        .click();
      await expect(page.getByTestId("linked-issues-result")).toBeVisible({
        timeout: 20_000,
      });
      expect(await overflow(), `result at ${width}px`).toBeLessThanOrEqual(0);
    });
  }
});
