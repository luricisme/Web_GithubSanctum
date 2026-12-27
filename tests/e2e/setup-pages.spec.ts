import AxeBuilder from "@axe-core/playwright";
import { resolve } from "node:path";
import { SETUP_EXTRA_PAGES, SETUP_PAGES } from "../../scripts/setup-pages.mjs";
import { expect, test, type Page } from "./helpers/hydrated";
import { SCHEMES } from "./helpers/views";

// Checks that every Setup page must pass, like the inbox views (accessibility, narrow widths,
// responsiveness of typing). They only read, so they run with the other read-only tests.

const ALL_PAGES = [...SETUP_PAGES, ...SETUP_EXTRA_PAGES];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const WIDTHS = [320, 375, 768, 1280];

async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${v.help})`),
  );
}

// Each press removes one collapsed button from the match, so always press the first.
async function openEveryOwner(page: Page) {
  const collapsed = page.locator("button[aria-expanded='false']");
  for (let left = await collapsed.count(); left > 0; left -= 1) {
    await collapsed.first().click();
  }
}

for (const colorScheme of SCHEMES) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const path of ALL_PAGES) {
      test(`${path} has no WCAG 2.2 AA violations`, async ({ page }) => {
        await page.goto(path);
        expect(await violations(page)).toEqual([]);
        // Open every owner so the repository rows are checked as well.
        await openEveryOwner(page);
        expect(await violations(page)).toEqual([]);
      });
    }
  });
}

test.describe("widths", () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== "w1280", "sets its own widths");
  });

  for (const width of WIDTHS) {
    test(`no horizontal scroll at ${width}px on every Setup page`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ALL_PAGES) {
        await page.goto(path);
        await openEveryOwner(page);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
    });
  }
});

const webVitalsPath = resolve(
  "node_modules/web-vitals/dist/web-vitals.iife.js",
);

declare global {
  interface Window {
    webVitals: typeof import("web-vitals");
    __setupInp: number[];
  }
}

test("INP stays under 200 ms while searching the repository list", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  await page.addScriptTag({ path: webVitalsPath });
  await page.evaluate(() => {
    window.__setupInp = [];
    window.webVitals.onINP((metric) => window.__setupInp.push(metric.value), {
      reportAllChanges: true,
      durationThreshold: 0,
    });
  });
  await page.getByLabel("Search repositories").click();
  await page.keyboard.type("billing", { delay: 30 });
  await page.keyboard.press("Backspace");

  await expect
    .poll(() => page.evaluate(() => window.__setupInp.length), {
      message: "no INP value was observed",
    })
    .toBeGreaterThan(0);
  const inp = Math.max(...(await page.evaluate(() => window.__setupInp)));
  expect(inp, `INP was ${inp} ms`).toBeLessThan(200);
});

test("Tab reaches the scope choice, the switches and the search with a visible outline", async ({
  page,
}) => {
  await page.goto("/setup/repositories");
  for (const stop of [
    // The top bar (feature 008) comes first.
    page.getByRole("banner").getByRole("link", { name: "Inbox", exact: true }),
    page
      .getByRole("banner")
      .getByRole("link", { name: "Activity", exact: true }),
    page.getByRole("banner").getByRole("link", { name: "Setup", exact: true }),
    page.getByRole("button", { name: "Dark theme" }),
    page.getByRole("link", { name: "Back to inbox" }),
    page.getByRole("link", { name: "Connections" }),
    page.getByRole("link", { name: "Schedule" }),
    page.getByRole("link", { name: "Repositories" }),
    page.getByRole("link", { name: "Rule sets" }),
    page.getByRole("link", { name: "Models" }),
    page.getByRole("link", { name: "Defaults" }),
    page.getByRole("radio", { name: /All, except hidden/ }),
    page.getByRole("switch", { name: "Keep reviewed PRs with new changes" }),
    // Feature 009 adds one switch to this group.
    page.getByRole("switch", { name: /Pre-tick .also resolve thread./ }),
    page.getByLabel("Search repositories"),
  ]) {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused();
    const outline = await stop.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
      };
    });
    expect(outline.style).not.toBe("none");
    expect(outline.width).toBeGreaterThan(0);
  }
});
