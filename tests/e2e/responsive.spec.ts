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
