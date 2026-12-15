import { resolve } from "node:path";
import { expect, test } from "./helpers/hydrated";
import { fixtureAction, resetStack } from "./helpers/stack";

// Lighthouse CI's navigation mode has no INP (research section 8), so INP is measured here.
const webVitalsPath = resolve(
  "node_modules/web-vitals/dist/web-vitals.iife.js",
);

declare global {
  interface Window {
    webVitals: typeof import("web-vitals");
    __inp: number[];
  }
}

test("INP stays under 200 ms for real keyboard and pointer input (FR-016)", async ({
  page,
}) => {
  await page.goto("/");
  await page.addScriptTag({ path: webVitalsPath });
  await page.evaluate(() => {
    window.__inp = [];
    // durationThreshold 0: report even fast interactions, so the test cannot pass by seeing nothing.
    window.webVitals.onINP((metric) => window.__inp.push(metric.value), {
      reportAllChanges: true,
      durationThreshold: 0,
    });
  });

  await page.getByRole("heading", { level: 1 }).click();
  await page.keyboard.press("Tab");
  // Typing in the search box filters the list on every key (FR-026).
  await page.getByRole("searchbox", { name: /Search/ }).click();
  await page.keyboard.type("proration", { delay: 30 });
  await page.keyboard.press("End");

  await expect
    .poll(() => page.evaluate(() => window.__inp.length), {
      message: "no INP value was observed",
    })
    .toBeGreaterThan(0);
  const inp = Math.max(...(await page.evaluate(() => window.__inp)));
  expect(inp, `INP was ${inp} ms`).toBeLessThan(200);
});

// Toggling Viewed and opening a large file are the two heavy interactions of the Files changed
// view. The Viewed mark is written to the shared database, so this runs with the stateful tests.
test.describe("@stateful PR Files changed", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("INP stays under 200 ms when toggling Viewed and expanding a large file", async ({
    page,
  }) => {
    await page.goto("/pr/lumen-works/web-app/1207?tab=files");
    await page.addScriptTag({ path: webVitalsPath });
    await page.evaluate(() => {
      window.__inp = [];
      window.webVitals.onINP((metric) => window.__inp.push(metric.value), {
        reportAllChanges: true,
        durationThreshold: 0,
      });
    });

    const checkbox = page.getByRole("checkbox", {
      name: "Viewed (local): src/checkout/form.tsx",
    });
    await checkbox.click();
    await expect(checkbox).toBeChecked();
    await checkbox.click();
    await expect(checkbox).not.toBeChecked();

    // A large file starts closed; opening it lays out its diff.
    await page.goto("/pr/harbor-co/atlas/5000?tab=files");
    await page.addScriptTag({ path: webVitalsPath });
    await page.evaluate(() => {
      window.__inp = [];
      window.webVitals.onINP((metric) => window.__inp.push(metric.value), {
        reportAllChanges: true,
        durationThreshold: 0,
      });
    });
    const id = await page
      .locator("details[data-file-path]:not([open])")
      .first()
      .getAttribute("id");
    const closed = page.locator(`#${id}`);
    await closed.scrollIntoViewIfNeeded();
    await closed.locator("summary").first().click();
    await expect(closed).toHaveAttribute("open", "");

    await expect
      .poll(() => page.evaluate(() => window.__inp.length), {
        message: "no INP value was observed",
      })
      .toBeGreaterThan(0);
    const inp = Math.max(...(await page.evaluate(() => window.__inp)));
    expect(inp, `INP was ${inp} ms`).toBeLessThan(200);
  });
});

// Feature 007: a file of 460 diff lines with a draft of 50 comments. Opening it, adding a comment, editing
// and deleting one are the heavy interactions of the review; each must stay under 200 ms (constitution VII).
test.describe("@stateful PR Files changed with a draft", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedLargeDraft" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("INP stays under 200 ms when opening the file, adding, editing and deleting a comment", async ({
    page,
  }) => {
    await page.goto("/pr/harbor-co/atlas/5000?tab=files");
    await page.addScriptTag({ path: webVitalsPath });
    await page.evaluate(() => {
      window.__inp = [];
      window.webVitals.onINP((metric) => window.__inp.push(metric.value), {
        reportAllChanges: true,
        durationThreshold: 0,
      });
    });

    const file = page.locator(
      'details[data-file-path="src/modules/m007/file7.ts"]',
    );
    await file.scrollIntoViewIfNeeded();
    if ((await file.getAttribute("open")) === null)
      await file.locator("summary").first().click();
    await expect(file).toHaveAttribute("open", "");
    await expect(file.locator("article[data-comment-id]")).toHaveCount(50);

    // add one of mine
    await file
      .getByRole("button", { name: "Add a comment on line 80" })
      .click();
    await page
      .getByTestId("composer")
      .getByRole("textbox")
      .first()
      .fill("One more.");
    await page
      .getByTestId("composer")
      .getByRole("button", { name: "Add comment" })
      .click();
    await expect(file.locator("article[data-comment-id]")).toHaveCount(51);

    // edit one
    const box = file.locator("article[data-comment-id]").first();
    await box.getByRole("button", { name: "Edit" }).click();
    await box.getByLabel("Comment text").fill("Edited under measurement.");
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box).toContainText("Edited under measurement.");

    // delete one
    await box.getByRole("button", { name: "Delete" }).click();
    await box.getByRole("button", { name: "Skip" }).click();
    await expect(file.locator("article[data-comment-id]")).toHaveCount(50);

    await expect
      .poll(() => page.evaluate(() => window.__inp.length), {
        message: "no INP value was observed",
      })
      .toBeGreaterThan(0);
    const inp = Math.max(...(await page.evaluate(() => window.__inp)));
    expect(inp, `INP was ${inp} ms`).toBeLessThan(200);
  });
});
