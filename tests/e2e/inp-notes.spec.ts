import { resolve } from "node:path";
import { expect, test } from "./helpers/hydrated";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 008, research R11: the margin layout measures every note and redraws its lines, so it is the
// new INP risk on a file with a big draft. Lighthouse has no INP, so it is measured here, as in
// inp.spec.ts: 50 comments on one file (the seeded large draft), then hover, focus, type, add a
// comment and resize the window, each under 200 ms.
const webVitalsPath = resolve(
  "node_modules/web-vitals/dist/web-vitals.iife.js",
);

declare global {
  interface Window {
    webVitals: typeof import("web-vitals");
    __inp: number[];
  }
}

test.describe("@stateful margin notes with a large draft", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedLargeDraft" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("INP stays under 200 ms with 50 margin notes: hover, focus, type, add, resize", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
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
    await expect(file.locator("article[data-comment-id]")).toHaveCount(50);

    // Hover and focus notes: each one lights its rows and its thin line.
    const notes = file.locator("[data-note][data-note-n]");
    for (let i = 0; i < 6; i += 1) await notes.nth(i).hover();
    await notes.nth(3).getByRole("button", { name: "Edit" }).focus();

    // Type in a comment, then save it.
    const box = file.locator("article[data-comment-id]").first();
    await box.getByRole("button", { name: "Edit" }).click();
    await box.getByLabel("Comment text").pressSequentially("typed under test", {
      delay: 20,
    });
    await box.getByRole("button", { name: "Save" }).click();

    // Add one of mine on a line.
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

    // Resize: every note is placed again.
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await notes.nth(0).hover();

    await expect
      .poll(() => page.evaluate(() => window.__inp.length), {
        message: "no INP value was observed",
      })
      .toBeGreaterThan(0);
    const inp = Math.max(...(await page.evaluate(() => window.__inp)));
    test.info().annotations.push({ type: "inp", description: `${inp} ms` });
    expect(inp, `INP was ${inp} ms`).toBeLessThan(200);
  });
});
