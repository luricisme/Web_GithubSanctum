import { SETUP_EXTRA_PAGES, SETUP_PAGES } from "../../scripts/setup-pages.mjs";
import { expect, test } from "./helpers/hydrated";
import { openInbox, withNewActivity, openF1 } from "./helpers/new-activity";
import { fixtureAction, resetStack } from "./helpers/stack";
import {
  showPartial,
  showStoredCopy,
  showUnavailableError,
} from "./helpers/pr-states";
import { PR_VIEWS, VIEWS } from "./helpers/views";

// Baselines change only through `npm run test:visual:update` (pinned image), never in CI (FR-015).
// The default inbox is captured in both themes, each state in the light theme (FR-024); each Setup
// page and each PR page is captured in both themes.
const SHOTS = [
  ...VIEWS.map((view) => ({ view, scheme: "light" as const })),
  { view: VIEWS[0], scheme: "dark" as const },
];

const SETUP_SHOTS = [...SETUP_PAGES, ...SETUP_EXTRA_PAGES].flatMap((path) =>
  (["light", "dark"] as const).map((scheme) => ({
    name: path.replace("/setup/", "setup-").replaceAll("/", "-"),
    path,
    scheme,
  })),
);

const PR_SHOTS = PR_VIEWS.filter((view) => view.visual).flatMap((view) =>
  (["light", "dark"] as const).map((scheme) => ({
    name: view.name,
    path: view.path,
    scheme,
  })),
);

for (const { name, path, scheme } of [...SETUP_SHOTS, ...PR_SHOTS]) {
  test.describe(`${name} ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(
      `${path} matches the approved baseline`,
      { tag: "@visual" },
      async ({ page }, testInfo) => {
        // Two columns do not fit at 375 px: the page shows unified there (spec US2).
        test.skip(
          name === "pr-files-split" && testInfo.project.name === "w375",
          "split falls back to unified at 375 px",
        );
        await page.goto(path);
        // The AI run panel of a PR page asks the server what a review needs; capture it settled.
        await page.waitForFunction(
          () =>
            !document.querySelector(
              '[data-testid="ai-run-panel"][data-state="loading"]',
            ),
        );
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
        // Two frames after the fonts are ready: the text of a native <select> is painted a frame later.
        await page.evaluate(() =>
          document.fonts.ready.then(
            () =>
              new Promise<void>((done) =>
                requestAnimationFrame(() =>
                  requestAnimationFrame(() => done()),
                ),
              ),
          ),
        );
        await expect(page).toHaveScreenshot(`${view.name}-${scheme}.png`, {
          fullPage: true,
          // The two disabled selects of this view anti-alias their text a hair differently from one run
          // to the next on a phone (about 640 of 320,000 pixels); every other view matches exactly.
          maxDiffPixels: view.name === "empty-unconnected" ? 1000 : 0,
        });
      },
    );
  });
}

// The thread panel open: beside the view from 1024 px, and the opened <details> below it.
for (const scheme of ["light", "dark"] as const) {
  test.describe(`pr-panel-open ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(
      "/pr/lumen-works/billing-api/482 with the panel open matches the approved baseline",
      { tag: "@visual" },
      async ({ page }) => {
        await page.goto("/pr/lumen-works/billing-api/482");
        const summary = page.getByText(/^Threads and comments \(\d+\)$/);
        if (await summary.isVisible()) await summary.click();
        await page.getByRole("button", { name: "All", exact: true }).click();
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`pr-panel-open-${scheme}.png`, {
          fullPage: true,
        });
      },
    );
  });
}

// The new-activity states of feature 004 need the stack's database changed, so they reset it before
// and after; the visual run uses one worker (package.json, scripts/visual-update.mjs), so nothing
// else is looking at the stack meanwhile.
for (const scheme of ["light", "dark"] as const) {
  test.describe(`new activity ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    test.beforeEach(async () => {
      await resetStack();
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test(
      "/ with new-activity badges matches the approved baseline",
      { tag: "@visual" },
      async ({ page }) => {
        await fixtureAction({ name: "openAll" });
        await openInbox(page);
        await expect(page.locator("[data-new-badge]").first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`ready-new-${scheme}.png`, {
          fullPage: true,
        });
      },
    );

    test(
      "/pr/lumen-works/billing-api/482 with New markers matches the approved baseline",
      { tag: "@visual" },
      async ({ page }) => {
        await withNewActivity(page);
        await openF1(page);
        await expect(
          page.locator("[data-new-marker]:visible").first(),
        ).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(
          `pr-conversation-new-${scheme}.png`,
          {
            fullPage: true,
          },
        );
      },
    );
  });
}

// The honest states of feature 004 (US5) need the fixture GitHub to fail, so they reset the stack
// before and after; the visual run uses one worker, so nothing else is looking at it meanwhile.
const PR_STATE_SHOTS = [
  { name: "pr-notice-stored", show: showStoredCopy },
  { name: "pr-notice-partial", show: showPartial },
  // Everything GitHub says about time comes from the real clock, so only the unavailable error is
  // captured; the rate-limited one is checked by pr-states.spec.ts.
  { name: "pr-error", show: showUnavailableError },
];

for (const { name, show } of PR_STATE_SHOTS) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`${name} ${scheme}`, () => {
      test.use({ colorScheme: scheme });
      test.afterEach(async () => {
        await resetStack();
      });

      test(
        `${name} matches the approved baseline`,
        { tag: "@visual" },
        async ({ page }) => {
          await show(page);
          await page.evaluate(() => document.fonts.ready);
          await expect(page).toHaveScreenshot(`${name}-${scheme}.png`, {
            fullPage: true,
          });
        },
      );
    });
  }
}
