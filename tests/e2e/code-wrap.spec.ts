import { expect, test } from "./helpers/hydrated";

// Tagged @stateful although it changes nothing: opening PR pages makes the page ask GitHub for the AI panel,
// and tests/e2e/inbox.spec.ts counts every read in the shared fixture log, so these specs must not run at
// the same time as it. The stateful half runs one test at a time.

// Feature 008, spec FR-003: a diff line longer than the room beside it wraps, keeps its indentation
// and is never cut with an ellipsis, so the page does not scroll sideways. The fixture PR has one such
// line (the postal code text in src/i18n/en.json).
test("@stateful a long diff line wraps, keeps its indent and is not cut", async ({
  page,
}) => {
  await page.goto("/pr/lumen-works/web-app/1207?tab=files");
  const region = page.getByRole("region", {
    name: /^Changes in src\/i18n\/en\.json/,
  });
  const text = region.getByText("Enter the postal code exactly").first();
  await expect(text).toBeVisible();

  const cell = text.locator(
    "xpath=ancestor-or-self::*[self::td or self::code or self::span][1]",
  );
  const style = await cell.evaluate((el) => {
    const s = getComputedStyle(el);
    return {
      whiteSpace: s.whiteSpace,
      textOverflow: s.textOverflow,
      lineHeight: parseFloat(s.lineHeight),
    };
  });
  // pre-wrap keeps the leading spaces and lets the line break; an ellipsis would mean it was cut.
  expect(style.whiteSpace).toBe("pre-wrap");
  expect(style.textOverflow).not.toBe("ellipsis");

  const height = (await cell.boundingBox())!.height;
  expect(height, "the long line takes more than one row").toBeGreaterThan(
    style.lineHeight * 1.5,
  );

  const sideways = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(sideways).toBeLessThanOrEqual(0);
});
