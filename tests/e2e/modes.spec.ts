import { expect, test } from "@playwright/test";

// Feature 008, FR-029 and the forced-colours edge case: meaning never rests on a fill alone, and
// reduced motion removes every transition.

test.describe("forced colours", () => {
  test.use({ forcedColors: "active" });

  test("every chip on the inbox has a border and a word", async ({ page }) => {
    await page.goto("/");
    const chips = page.locator('[data-slot="badge"]:visible');
    await expect(chips.first()).toBeVisible();
    const odd = await chips.evaluateAll((els) =>
      els
        .filter(
          (el) =>
            parseFloat(getComputedStyle(el).borderTopWidth) < 1 ||
            !el.textContent?.trim(),
        )
        .map((el) => el.outerHTML.slice(0, 80)),
    );
    expect(odd).toEqual([]);
  });

  test("every margin note on the files page has a border, a number and a source word", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/pr/lumen-works/web-app/1207?tab=files");
    const notes = page.locator("[data-note]:visible");
    await expect(notes.first()).toBeVisible();
    const odd = await notes.evaluateAll((els) =>
      els
        .filter(
          (el) =>
            parseFloat(getComputedStyle(el).borderTopWidth) < 1 ||
            !/GitHub|AI suggestion|Mine|Was line|Outdated|Unresolved|Resolved/.test(
              el.textContent ?? "",
            ),
        )
        .map((el) => (el.textContent ?? "").slice(0, 60)),
    );
    expect(odd).toEqual([]);
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("controls, notes and the theme switch do not animate, and the theme changes at once", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/pr/lumen-works/web-app/1207?tab=files");
    const longest = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) =>
          Math.max(
            ...getComputedStyle(el)
              .transitionDuration.split(",")
              .map((d) => parseFloat(d) * (d.includes("ms") ? 1 : 1000)),
          ),
        );
    for (const selector of [
      "button[aria-pressed]",
      '[data-slot="badge"]',
      "[data-note]",
      "tr[data-range]",
    ])
      expect(await longest(selector), selector).toBe(0);
    const background = () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const before = await background();
    await page.getByRole("button", { name: "Dark theme" }).click();
    expect(await background(), "no fade: changed on the next read").not.toBe(
      before,
    );
  });
});
