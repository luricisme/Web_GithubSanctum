import type { Locator } from "@playwright/test";
import { expect, test, type Page } from "./helpers/hydrated";
import { fixtureAction, resetStack, setFixtureMode } from "./helpers/stack";
import { showRateLimitedError, showStoredCopy } from "./helpers/pr-states";

// Tab order in reading order: the top bar (feature 008: Inbox, Setup, the theme switch), the header,
// tabs, toolbar, then the first row.
const STOPS: ((page: Page) => Locator)[] = [
  (page) => page.getByRole("banner").getByRole("link", { name: "Inbox" }),
  (page) => page.getByRole("banner").getByRole("link", { name: "Activity" }),
  (page) => page.getByRole("banner").getByRole("link", { name: "Setup" }),
  (page) => page.getByRole("button", { name: "Dark theme" }),
  (page) => page.getByRole("button", { name: "Refresh" }),
  (page) => page.getByRole("tab", { name: "My PRs" }),
  (page) => page.getByRole("searchbox", { name: /Search/ }),
  (page) => page.getByRole("combobox", { name: "Repository" }),
  (page) => page.getByRole("combobox", { name: "Sort" }),
  (page) => page.getByRole("switch", { name: "Hide drafts" }),
  (page) => page.getByRole("tabpanel"),
  (page) =>
    page.getByRole("list", { name: "Pull requests" }).getByRole("link").first(),
  (page) => page.getByRole("link", { name: /^Open in app/ }).first(),
  (page) => page.getByRole("link", { name: /^Open on GitHub/ }).first(),
];

test("Tab reaches every control in reading order, each with a visible outline (FR-022)", async ({
  page,
}) => {
  await page.goto("/");
  for (const stop of STOPS) {
    await page.keyboard.press("Tab");
    const target = stop(page);
    await expect(target).toBeFocused();
    const outline = await target.evaluate((el) => {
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

test("arrow keys move between the two tabs", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "My PRs" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "Awaiting my review" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "My PRs" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("a truncated title shows its full value in the tooltip on keyboard focus, and Escape hides it (FR-021, WCAG 1.4.13)", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", {
    name: /^Replace the legacy synchronous notification dispatcher/,
  });
  const tooltip = page
    .locator("[data-tooltip]")
    .filter({ hasText: "reports delivery metrics" });
  await expect(tooltip).toBeHidden();
  await link.scrollIntoViewIfNeeded();
  await link.focus();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("UTC");
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
});

test("a truncated title shows its full value in the tooltip on hover", async ({
  page,
}) => {
  await page.goto("/");
  const link = page.getByRole("link", {
    name: /^Replace the legacy synchronous notification dispatcher/,
  });
  await link.scrollIntoViewIfNeeded();
  await link.hover();
  await expect(
    page
      .locator("[data-tooltip]")
      .filter({ hasText: "reports delivery metrics" }),
  ).toBeVisible();
});

test.describe("PR page", () => {
  test("Tab reaches the header controls first, then the content in order, each with a visible outline and no trap", async ({
    page,
  }) => {
    await page.goto("/pr/lumen-works/billing-api/482");
    // The body streams in behind the header; tab once it is there.
    await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
    const seen: string[] = [];
    for (let step = 0; step < 40; step++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const style = getComputedStyle(el);
        return {
          name:
            el.getAttribute("aria-label") ??
            el.textContent?.trim().slice(0, 40) ??
            "",
          outlineStyle: style.outlineStyle,
          outlineWidth: parseFloat(style.outlineWidth),
          top: el.getBoundingClientRect().top + window.scrollY,
        };
      });
      // Focus left the page (back to the browser): there is no trap.
      if (!info) break;
      expect(info.outlineStyle, info.name).not.toBe("none");
      expect(info.outlineWidth, info.name).toBeGreaterThan(0);
      seen.push(info.name);
    }
    // The top bar comes first (feature 008), then the page's own header, in reading order.
    expect(seen.slice(0, 4)).toEqual([
      "Inbox",
      "Activity",
      "Setup",
      "Dark theme",
    ]);
    expect(seen[4]).toBe("Back to inbox");
    expect(seen[5]).toBe("Open on GitHub");
    expect(seen.length).toBeGreaterThan(5);
  });
});

test.describe("PR page, Files changed", () => {
  test("Tab reaches the tab, each file's summary and its Viewed checkbox in order, with a visible outline", async ({
    page,
  }) => {
    await page.goto("/pr/lumen-works/billing-api/482?tab=files");
    // The file list is a "Files (n)" button below 1360px (feature 008), so wait for the first file.
    await expect(
      page.locator("details[data-file-path] summary").first(),
    ).toBeVisible();
    await expect(page.locator("[data-pr-frame][data-hydrated]")).toBeAttached();
    // Radix makes the tab list tabbable once its tabs have registered, a moment after hydration.
    await expect(page.getByRole("tablist")).toHaveAttribute("tabindex", "0");
    const seen: string[] = [];
    for (let step = 0; step < 80; step++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const style = getComputedStyle(el);
        return {
          name:
            el.getAttribute("aria-label") ??
            el.textContent?.trim().slice(0, 60) ??
            "",
          tag: el.tagName,
          outlineStyle: style.outlineStyle,
          outlineWidth: parseFloat(style.outlineWidth),
        };
      });
      if (!info) break;
      expect(info.outlineStyle, info.name).not.toBe("none");
      expect(info.outlineWidth, info.name).toBeGreaterThan(0);
      seen.push(`${info.tag}:${info.name}`);
    }
    const at = (needle: string) =>
      seen.findIndex((entry) => entry.includes(needle));
    expect(at("Back to inbox")).toBeGreaterThanOrEqual(0);
    expect(at("Files changed")).toBeGreaterThan(at("Back to inbox"));
    const summary = at("SUMMARY:src/proration/calc.ts");
    const checkbox = at("Viewed (local): src/proration/calc.ts");
    expect(checkbox).toBeGreaterThan(at("Files changed"));
    // The checkbox is drawn over the end of the summary row and comes just before it in the tab order.
    expect(checkbox).toBe(summary - 1);
  });
});

test.describe("PR page, thread panel", () => {
  test("Tab order is header, tabs, panel, then the view; a jump moves focus to its target and Escape brings it back", async ({
    page,
  }) => {
    await page.goto("/pr/lumen-works/billing-api/482");
    await expect(page.getByRole("list", { name: "Timeline" })).toBeVisible();
    await expect(page.locator("[data-pr-frame][data-hydrated]")).toBeAttached();
    // Radix makes the tab list tabbable once its tabs have registered, a moment after hydration.
    await expect(page.getByRole("tablist")).toHaveAttribute("tabindex", "0");
    const wide = page.viewportSize()!.width >= 1024;
    const seen: string[] = [];
    // The AI run panel (feature 007) sits between the header and the tabs, so there are more stops.
    for (let step = 0; step < 30; step++) {
      await page.keyboard.press("Tab");
      const name = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        return el.getAttribute("data-panel-entry") !== null
          ? "panel-entry"
          : el.getAttribute("role") === "tab"
            ? `tab:${el.textContent?.trim()}`
            : el.tagName === "SUMMARY"
              ? "summary"
              : (el.getAttribute("aria-label") ??
                el.textContent?.trim().slice(0, 40) ??
                "");
      });
      if (name === null) break;
      // A checkbox or a field has no text of its own (the AI run panel has several): keep its place in the order.
      seen.push(name || "control");
    }
    const at = (needle: string) =>
      seen.findIndex((entry) => entry.includes(needle));
    // The top bar (Inbox, Activity, Setup, the theme switch) comes first: four stops.
    expect(at("Back to inbox")).toBe(4);
    expect(at("tab:Conversation")).toBeGreaterThan(at("Open on GitHub"));
    // The panel comes after the tabs: its button (wide) or its summary (narrow, closed).
    const afterTabs = at("tab:Conversation");
    const panel = wide
      ? at("Unresolved")
      : seen.findIndex(
          (entry, index) => entry === "summary" && index > afterTabs,
        );
    expect(panel).toBeGreaterThan(at("tab:Conversation"));
    // And before anything in the view (the first control there is a link in the timeline).
    const view = seen.findIndex(
      (entry, index) => index > panel && entry === "Open on GitHub",
    );
    if (view !== -1) expect(view).toBeGreaterThan(panel);

    // A jump moves focus to the target, and Escape gives it back to the entry.
    if (!wide) await page.getByText(/^Threads and comments \(\d+\)$/).click();
    const entry = page.getByRole("button", {
      name: /src\/proration\/calc\.ts:8 /,
    });
    await entry.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-current]")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(entry).toBeFocused();
  });
});

test.describe("@stateful PR states", () => {
  test.afterEach(async () => {
    await resetStack();
  });

  test("Try again and Back to inbox work from the keyboard", async ({
    page,
  }) => {
    await showStoredCopy(page);
    const retry = page
      .locator('[data-pr-notice="stored"]')
      .getByRole("button", { name: "Try again" });
    await setFixtureMode("ok");
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-pr-notice="stored"]')).toHaveCount(0, {
      timeout: 15_000,
    });

    // With no copy the error has Try again and the way out, both reachable by Tab.
    await showRateLimitedError(page);
    const state = page.locator('[data-pr-state="error"]');
    await state.getByRole("button", { name: "Try again" }).focus();
    await page.keyboard.press("Tab");
    await expect(
      state.getByRole("link", { name: "Back to inbox" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/(\?.*)?$/);
  });
});

test.describe("@stateful inbox with new-activity badges", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("a badge is text, not a stop: Tab goes from the title to Open in app", async ({
    page,
  }) => {
    await fixtureAction({ name: "openAll" });
    await page.goto("/");
    await page.getByRole("tab", { name: "My PRs" }).focus();
    const row = page
      .getByRole("list", { name: "Pull requests" })
      .getByRole("listitem")
      .filter({ has: page.locator("[data-new-badge]") })
      .first();
    await expect(row).toBeVisible();
    await row.getByRole("link").first().focus();
    await page.keyboard.press("Tab");
    await expect(row.getByRole("link", { name: /^Open in app/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      row.getByRole("link", { name: /^Open on GitHub/ }),
    ).toBeFocused();
  });
});
