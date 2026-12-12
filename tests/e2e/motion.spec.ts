import { expect, test } from "./helpers/hydrated";
import { PR_VIEWS, VIEWS } from "./helpers/views";

test.use({ reducedMotion: "reduce" });

for (const view of [...VIEWS, ...PR_VIEWS]) {
  test(`${view.path} has no running animation and instant transitions (SC-008)`, async ({
    page,
  }) => {
    await page.goto(view.path);
    if (view.figures > 0) {
      await expect(page.locator("[data-hairline-figure]")).toHaveAttribute(
        "data-state",
        "ready",
      );
    }
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);

    const slow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'button, a, input, [role="tab"], [role="switch"], [role="combobox"]',
        ),
      ]
        .map((el) => ({
          el: el.tagName + (el.getAttribute("role") ?? ""),
          duration: getComputedStyle(el).transitionDuration,
        }))
        .filter(({ duration }) =>
          duration.split(",").some((d) => parseFloat(d) > 0),
        ),
    );
    expect(slow).toEqual([]);
  });
}
