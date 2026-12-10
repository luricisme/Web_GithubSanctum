import { expect, test } from "./helpers/hydrated";
import { VIEWS } from "./helpers/views";

// Baselines change only through `npm run test:visual:update` (pinned image), never in CI (FR-015).
// The default inbox is captured in both themes, each state in the light theme (FR-024).
const SHOTS = [
  ...VIEWS.map((view) => ({ view, scheme: "light" as const })),
  { view: VIEWS[0], scheme: "dark" as const },
];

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
