import { expect, test, type Page } from "./helpers/hydrated";
import {
  clearFixtureDesktop,
  resetStack,
  setFixtureDesktop,
} from "./helpers/stack";
import { SCHEMES } from "./helpers/views";

// Baselines of the first-start screen of the desktop app (feature 014): empty, one error, GitHub saved.
// They change only through `npm run test:visual:update` (pinned image).

test.beforeEach(async () => {
  await resetStack();
  setFixtureDesktop();
});
// After each: without a key the stack cannot fetch its sample data at the next reset.
test.afterEach(() => clearFixtureDesktop());

async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

for (const scheme of SCHEMES) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });

    test(
      "the first-start screen matches the approved baselines",
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto("/welcome");
        await shot(page, `welcome-empty-${scheme}`);

        const save = page.getByRole("button", { name: "Save GitHub" });
        await save.click();
        await expect(page.getByLabel("GitHub token")).toBeFocused();
        await shot(page, `welcome-error-${scheme}`);

        await page.getByLabel("GitHub token").fill("fixture-key-github");
        await save.click();
        await expect(page.getByText(/^Connected as/)).toBeVisible();
        await shot(page, `welcome-saved-${scheme}`);
      },
    );
  });
}
