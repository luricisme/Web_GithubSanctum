import { SETUP_PAGES } from "../../scripts/setup-pages.mjs";
import { expect, test } from "./helpers/hydrated";
import { VIEWS } from "./helpers/views";

// Baselines change only through `npm run test:visual:update` (pinned image), never in CI (FR-015).
// The default inbox is captured in both themes, each state in the light theme (FR-024); each Setup
// page is captured in both themes.
const SHOTS = [
  ...VIEWS.map((view) => ({ view, scheme: "light" as const })),
  { view: VIEWS[0], scheme: "dark" as const },
];

const SETUP_SHOTS = SETUP_PAGES.flatMap((path) =>
  (["light", "dark"] as const).map((scheme) => ({
    name: path.replace("/setup/", "setup-"),
    path,
    scheme,
  })),
);

for (const { name, path, scheme } of SETUP_SHOTS) {
  test.describe(`${name} ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(
      `${path} matches the approved baseline`,
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`${name}-${scheme}.png`, {
          fullPage: true,
        });
      },
    );
  });
}

for (const { view, scheme } of SHOTS) {
  test.describe(`${view.name} ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(
      `${view.path} matches the approved baseline`,
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto(view.path);
        if (view.figures > 0) {
          await expect(page.locator("[data-hairline-figure]")).toHaveAttribute(
            "data-state",
            "ready",
          );
        }
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`${view.name}-${scheme}.png`, {
          fullPage: true,
        });
      },
    );
  });
}
