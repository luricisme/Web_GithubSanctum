import { pathToFileURL } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { SCHEMES } from "./helpers/views";

// The page the desktop app shows while it starts (specs/014-desktop-app/contracts/desktop-shell.md).
// It is opened as a file, as the shell does; `npm run build` makes it.
const PAGE = pathToFileURL("desktop/dist/starting.html").href;

for (const colorScheme of SCHEMES) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    test("the starting page is accessible and fits the window", async ({
      page,
    }) => {
      await page.goto(PAGE);
      await expect(
        page.getByRole("heading", { name: "GithubSanctum", level: 1 }),
      ).toBeVisible();
      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBe(0);
    });

    test(
      "the starting page matches the approved baseline",
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto(PAGE);
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`starting-${colorScheme}.png`);
      },
    );
  });
}

test("the starting page uses the app's own font and the theme's paper", async ({
  page,
}) => {
  await page.goto(PAGE);
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((font) => font.status === "loaded")
      .map((font) => font.family.replaceAll('"', ""));
  });
  expect(loaded).toContain("fontBody");
  const paper = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "light" });
  const light = await paper();
  await page.emulateMedia({ colorScheme: "dark" });
  expect(await paper()).not.toBe(light);
});

test("nothing on the starting page moves, runs a script or can be used", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(PAGE);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(
    page.locator("script, a, button, input, select, textarea, [tabindex]"),
  ).toHaveCount(0);
});
