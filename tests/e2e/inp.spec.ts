import { resolve } from "node:path";
import { expect, test } from "./helpers/hydrated";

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
