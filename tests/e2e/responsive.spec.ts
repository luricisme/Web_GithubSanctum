import { expect, test } from "./helpers/hydrated";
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
