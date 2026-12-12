import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/hydrated";
import { openInbox, withNewActivity, openF1 } from "./helpers/new-activity";
import {
  showPartial,
  showRateLimitedError,
  showStoredCopy,
} from "./helpers/pr-states";
import { fixtureAction, resetStack } from "./helpers/stack";
import { PR_VIEWS, SCHEMES, VIEWS } from "./helpers/views";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// One line per offending node: rule id, selector and what to fix (FR-021).
async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${v.help})`),
  );
}

// The figure loads after the page; test the drawing, not the empty box.
async function settled(page: Page, figures: number) {
  if (figures > 0) {
    await expect(page.locator("[data-hairline-figure]")).toHaveAttribute(
      "data-state",
      "ready",
    );
  }
}

for (const colorScheme of SCHEMES) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const view of [...VIEWS, ...PR_VIEWS]) {
      test(`${view.path} has no WCAG 2.2 AA violations (FR-022)`, async ({
        page,
      }) => {
        await page.goto(view.path);
        await settled(page, view.figures);
        expect(await violations(page)).toEqual([]);
      });
    }
  });
}

// The panel is a closed <details> below 1024 px: check it open too, and with an entry jumped to.
for (const colorScheme of SCHEMES) {
  test.describe(`${colorScheme} theme, thread panel open`, () => {
    test.use({ colorScheme });

    test("the panel open, and after a jump, has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await page.goto("/pr/lumen-works/billing-api/482");
      const summary = page.getByText(/^Threads and comments \(\d+\)$/);
      if (await summary.isVisible()) await summary.click();
      await page.getByRole("button", { name: "All", exact: true }).click();
      expect(await violations(page)).toEqual([]);

      await page
        .getByRole("button", { name: /src\/proration\/calc\.ts:8 / })
        .click();
      await expect(page.locator("[data-current]")).toBeFocused();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// New-activity badges in the inbox and New markers in the PR (feature 004). They need the stack's
// database changed, so they run with the stateful tests.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, new activity`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the inbox with badges has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await fixtureAction({ name: "openAll" });
      await openInbox(page);
      await expect(page.locator("[data-new-badge]").first()).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test("the PR with New markers has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await withNewActivity(page);
      await openF1(page);
      await expect(
        page.locator("[data-new-marker]:visible").first(),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// The honest states of feature 004 (US5): the stored copy, the partial notice and the error with no
// copy. They put the fixture GitHub in a failing mode, so they run with the stateful tests.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, PR states`, () => {
    test.use({ colorScheme });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the stored copy with its notice has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await showStoredCopy(page);
      expect(await violations(page)).toEqual([]);
    });

    test("the partial notice has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await showPartial(page);
      expect(await violations(page)).toEqual([]);
    });

    test("a rate-limited error with no copy has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await showRateLimitedError(page);
      expect(await violations(page)).toEqual([]);
    });
  });
}

test.describe("forced colors", () => {
  test.use({ forcedColors: "active" });

  test("state badges keep their text and a visible border (SC-006)", async ({
    page,
  }) => {
    await page.goto("/");
    const badge = page
      .getByRole("listitem")
      .first()
      .locator('[data-slot="badge"]')
      .first();
    await expect(badge).toBeVisible();
    for (const text of ["Failing", "Changes requested"]) {
      await expect(page.getByText(new RegExp(text)).first()).toBeVisible();
    }
    const border = await badge.evaluate(
      (el) => getComputedStyle(el).borderTopWidth,
    );
    expect(parseFloat(border)).toBeGreaterThan(0);
    const selected = await page
      .getByRole("tab", { name: "My PRs" })
      .evaluate((el) => getComputedStyle(el).textDecorationLine);
    expect(selected).toContain("underline");
  });
});
