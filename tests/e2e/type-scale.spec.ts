import { SETUP_EXTRA_PAGES, SETUP_PAGES } from "../../scripts/setup-pages.mjs";
import { expect, test, type Page } from "./helpers/hydrated";

// Tagged @stateful although it changes nothing: opening PR pages makes the page ask GitHub for the AI panel,
// and tests/e2e/inbox.spec.ts counts every read in the shared fixture log, so these specs must not run at
// the same time as it. The stateful half runs one test at a time.

// Feature 008, spec FR-001 and FR-002 (specs/008-design-refresh/contracts/tokens.md "Type contract"):
// reading text in Figtree, code and paths in JetBrains Mono, comment prose 18px, interface text and
// code 16px, the PR title 32px, nothing under 14px, and only the regular and medium weights.

const PR = "/pr/lumen-works/web-app/1207";
const PAGES = [
  "/",
  PR,
  `${PR}?tab=files`,
  "/drafts",
  ...SETUP_PAGES,
  ...SETUP_EXTRA_PAGES,
];

// The families next/font generates have hashed names, so read what the page itself calls them.
const faces = (page: Page) =>
  page.evaluate(() => {
    const first = (name: string) =>
      getComputedStyle(document.documentElement)
        .getPropertyValue(name)
        .split(",")[0]
        .trim()
        .replace(/['"]/g, "");
    return { body: first("--font-face-body"), mono: first("--font-face-mono") };
  });

const familyOf = (locator: ReturnType<Page["locator"]>) =>
  locator.evaluate((el) =>
    getComputedStyle(el).fontFamily.split(",")[0].trim().replace(/['"]/g, ""),
  );

// Every visible text node and every form control with its own text: size and weight.
const audit = (page: Page) =>
  page.evaluate(() => {
    const small: string[] = [];
    const weights: string[] = [];
    const seen = new Set<Element>();
    const check = (el: Element, text: string) => {
      if (seen.has(el)) return;
      seen.add(el);
      if (el.closest("script, style, noscript, svg")) return;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      const size = parseFloat(style.fontSize);
      const weight = Number(style.fontWeight);
      const label = `${el.tagName.toLowerCase()} "${text.trim().slice(0, 32)}" ${size}px / ${weight}`;
      if (size < 14) small.push(label);
      if (weight !== 400 && weight !== 500) weights.push(label);
    };
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent?.trim() && node.parentElement)
        check(node.parentElement, node.textContent);
    }
    // A control draws its value without a text node.
    for (const el of document.querySelectorAll(
      "input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea",
    ))
      check(el, el.tagName);
    return { small, weights };
  });

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`@stateful ${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const path of PAGES) {
      test(`${path}: no text under 14px, only weights 400 and 500`, async ({
        page,
      }) => {
        await page.goto(path);
        const { small, weights } = await audit(page);
        expect(small, "text under 14px").toEqual([]);
        expect(weights, "weights other than 400 and 500").toEqual([]);
      });
    }

    test("a PR conversation: title 32px, prose 18px, buttons 16px, branch in mono", async ({
      page,
    }) => {
      await page.goto(PR);
      const { body, mono } = await faces(page);
      const title = page.getByRole("heading", { level: 1 });
      await expect(title).toHaveCSS("font-size", "32px");
      expect(await familyOf(title)).toBe(body);
      const prose = page.locator("[data-prose] p").first();
      await expect(prose).toHaveCSS("font-size", "18px");
      expect(await familyOf(prose)).toBe(body);
      await expect(
        page.getByRole("link", { name: /^Open on GitHub/ }).first(),
      ).toHaveCSS("font-size", "16px");
      // Branch names and commit ids are code (FR-001).
      expect(
        await familyOf(
          page.getByText("feature/review-01", { exact: false }).first(),
        ),
      ).toBe(mono);
      expect(
        await familyOf(
          page
            .getByRole("link", { name: /^Commit .* on GitHub/ })
            .locator("code")
            .first(),
        ),
      ).toBe(mono);
    });

    test("the changed files: a diff line 16px in mono, file paths in mono", async ({
      page,
    }) => {
      await page.goto(`${PR}?tab=files`);
      const { mono } = await faces(page);
      const line = page
        .getByRole("region", { name: /^Changes in src\/checkout\/form\.tsx/ })
        .getByText("export function CheckoutForm()")
        .first();
      await expect(line).toHaveCSS("font-size", "16px");
      expect(await familyOf(line)).toBe(mono);
      expect(await familyOf(page.locator('a[href^="#file-"]').first())).toBe(
        mono,
      );
      expect(
        await familyOf(
          page.locator("[data-file-path] summary").first().getByText(/src\//),
        ),
      ).toBe(mono);
    });

    test("the inbox: row title 16px in the body face, branch in mono", async ({
      page,
    }) => {
      await page.goto("/");
      const { body, mono } = await faces(page);
      const title = page
        .getByRole("link", { name: "Add proration for mid-cycle plan changes" })
        .first();
      await expect(title).toHaveCSS("font-size", "16px");
      expect(await familyOf(title)).toBe(body);
      expect(
        await familyOf(
          page
            .getByText("feature/mine-01", { exact: false })
            .locator("visible=true")
            .first(),
        ),
      ).toBe(mono);
    });
  });
}
