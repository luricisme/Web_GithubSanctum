import { SETUP_PAGES } from "../../scripts/setup-pages.mjs";
import { expect, test, type Page } from "./helpers/hydrated";

// Tagged @stateful although it changes nothing: opening PR pages makes the page ask GitHub for the AI panel,
// and tests/e2e/inbox.spec.ts counts every read in the shared fixture log, so these specs must not run at
// the same time as it. The stateful half runs one test at a time.

// Feature 008, spec FR-004: every screen reflows at 200% and 400% zoom (a 1280px window gives 640 and
// 320 CSS pixels) and with text-only enlargement, with no sideways scroll of the page and every
// control still in view and reachable.

const PR = "/pr/lumen-works/web-app/1207";
const PAGES = [
  "/",
  PR,
  `${PR}?tab=files`,
  "/drafts",
  "/activity",
  SETUP_PAGES[0],
];

async function reflowProblems(page: Page) {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1)
      problems.push(
        `page scrolls sideways: ${root.scrollWidth} > ${root.clientWidth}`,
      );
    for (const el of document.querySelectorAll(
      "button, a[href], input, select, textarea, summary",
    )) {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (box.width === 0 || box.height === 0) continue;
      if (
        el.closest(
          "[hidden], [aria-hidden=true], details:not([open]) > :not(summary)",
        )
      )
        continue;
      // An element inside its own scroll box (a table, a diff) may reach past the viewport.
      let scroller: Element | null = el.parentElement;
      let scrolls = false;
      while (scroller && scroller !== document.body) {
        const overflow = getComputedStyle(scroller).overflowX;
        if (overflow === "auto" || overflow === "scroll") scrolls = true;
        scroller = scroller.parentElement;
      }
      if (!scrolls && (box.right > root.clientWidth + 1 || box.left < -1))
        problems.push(
          `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 24)}" is cut off`,
        );
      // A tab keeps a roving tabindex (arrow keys move between tabs): reachable, by design.
      if (
        el.getAttribute("tabindex") === "-1" &&
        el.tagName !== "SUMMARY" &&
        el.getAttribute("role") !== "tab"
      )
        problems.push(`${el.tagName.toLowerCase()} is out of the tab order`);
    }
    return problems;
  });
}

for (const [label, width, height] of [
  ["400% zoom", 320, 568],
  ["200% zoom", 640, 400],
] as const) {
  test.describe(`@stateful ${label}`, () => {
    test.use({ viewport: { width, height } });
    for (const path of PAGES) {
      test(`${path} reflows`, async ({ page }) => {
        await page.goto(path);
        expect(await reflowProblems(page)).toEqual([]);
      });
    }
  });
}

// A browser's larger-text setting enlarges the root size without zooming the page; the app sizes in
// rem, so setting the root to 200% simulates it.
test.describe("@stateful text-only enlargement to 200%", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  for (const path of PAGES) {
    test(`${path} reflows`, async ({ page }) => {
      await page.goto(path);
      await page.addStyleTag({
        content: "html { font-size: 200% !important; }",
      });
      expect(await reflowProblems(page)).toEqual([]);
    });
  }
});
