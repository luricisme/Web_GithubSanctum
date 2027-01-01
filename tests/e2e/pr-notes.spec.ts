import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 008, User Story 2, as changed by feature 015 (FR-006): on the changed files of a PR, comments and AI
// findings sit under their lines at every width, numbered, with ranges marked, and the code of every file has the
// same width. F2 (lumen-works/web-app#1207) with the seeded review draft: three notes on consecutive lines of
// schema.ts, GitHub threads on form.tsx and validation.ts, and one outdated thread.
//
// Stateful: it seeds the shared database, so it runs alone (and see inbox.spec.ts on why PR pages are
// kept out of the parallel half).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const schema = (page: Page) =>
  page.getByRole("region", { name: "Changes in src/checkout/schema.ts" });
const section = (page: Page, path: string) =>
  page.locator(`details[data-file-path="${path}"]`);

const box = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

test.describe("@stateful notes", () => {
  test.beforeEach(async ({ page }) => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedReviewDraft" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(F2);
    await expect(
      page.locator("[data-note]:visible").first(),
      "notes are on the page",
    ).toBeVisible();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  // Measured as the page arrives. The AI panel is taller once it is ready and moves the line below the fold; that
  // was so before feature 015 too (specs/015-desktop-ui-fixes/spec.md, SC-001).
  test("the first changed line is on the first screen", async ({ page }) => {
    for (const [width, height] of [
      [1280, 800],
      [1440, 900],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(F2);
      const first = page
        .getByRole("region", { name: /^Changes in src\/checkout\/form\.tsx/ })
        .getByText("export function CheckoutForm()")
        .first();
      const { bottom } = await box(first);
      expect(bottom, `${width}x${height}`).toBeLessThanOrEqual(height);
    }
  });

  for (const width of [1000, 1280, 1920])
    test(`at ${width}px each note is under its line, in line order, and none overlap`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      const notes = section(page, "src/checkout/schema.ts").locator(
        "[data-note][data-note-n]",
      );
      const count = await notes.count();
      expect(count).toBeGreaterThanOrEqual(3);
      let above = -Infinity;
      for (let i = 0; i < count; i += 1) {
        const id = await notes.nth(i).getAttribute("data-note");
        const row = await box(
          schema(page).locator(`tr[data-range-last~="${id}"]`),
        );
        const note = await box(notes.nth(i));
        expect(note.top, `${id} under its line`).toBeGreaterThanOrEqual(
          row.bottom - 1,
        );
        expect(note.top, "no overlap").toBeGreaterThanOrEqual(above - 1);
        above = note.bottom;
      }
    });

  test("the number on the code row equals the number on the note, with a label and a source word", async ({
    page,
  }) => {
    const notes = section(page, "src/checkout/schema.ts").locator(
      "[data-note][data-note-n]",
    );
    for (let i = 0; i < (await notes.count()); i += 1) {
      const note = notes.nth(i);
      const id = (await note.getAttribute("data-note"))!;
      const n = (await note.getAttribute("data-note-n"))!;
      await expect(note.locator("[data-note-marker]").first()).toHaveText(n);
      await expect(schema(page).locator(`[data-pin="${id}"]`)).toHaveText(n);
      await expect(note.locator("[data-note-label]").first()).toHaveText(
        /^Lines? \d+( to \d+)?$/,
      );
    }
    // Each source carries its word: GitHub, AI suggestion or Mine.
    const text = await section(page, "src/checkout/schema.ts").innerText();
    expect(text).toMatch(/AI suggestion/);
    expect(text).toMatch(/Mine|my comment/i);
  });

  test("a note about two lines marks both rows and says Lines N to M", async ({
    page,
  }) => {
    await schema(page)
      .getByRole("button", { name: "Add a comment on line 5" })
      .click();
    await schema(page)
      .getByRole("button", { name: "Add a comment on line 6" })
      .click({ modifiers: ["Shift"] });
    const composer = page.getByTestId("composer");
    await composer
      .getByRole("textbox")
      .first()
      .fill("This range needs a test.");
    await composer.getByRole("button", { name: "Add comment" }).click();

    const mine = page
      .locator('[data-note][data-note-source="mine"]')
      .filter({ hasText: "This range needs a test." });
    await expect(mine).toBeVisible();
    await expect(mine.locator("[data-note-label]").first()).toHaveText(
      "Lines 5 to 6",
    );
    const id = (await mine.getAttribute("data-note"))!;
    const ranged = schema(page).locator(`tr[data-range~="${id}"]`);
    await expect(ranged).toHaveCount(2);
    await expect(
      schema(page).locator(`tr[data-range-first~="${id}"]`),
    ).toHaveCount(1);
    await expect(
      schema(page).locator(`tr[data-range-last~="${id}"]`),
    ).toHaveCount(1);
  });

  test("hovering or focusing a note links its rows, and a row links its note, by more than a tint", async ({
    page,
  }) => {
    const note = page.locator('[data-note][data-note-source="ai"]').first();
    const id = (await note.getAttribute("data-note"))!;
    const before = await note.evaluate(
      (el) => getComputedStyle(el).borderTopColor,
    );
    await note.hover();
    await expect(
      schema(page).locator(`tr[data-range~="${id}"]`).first(),
    ).toHaveAttribute("data-linked", "true");
    await expect(note).toHaveAttribute("data-linked", "true");
    expect(
      await note.evaluate((el) => getComputedStyle(el).borderTopColor),
    ).not.toBe(before);

    // And the other way: hovering the row lights the note.
    await page.mouse.move(0, 0);
    await expect(note).not.toHaveAttribute("data-linked", "true");
    await schema(page).locator(`tr[data-range~="${id}"]`).first().hover();
    await expect(note).toHaveAttribute("data-linked", "true");

    // Keyboard focus inside a note does the same.
    await page.mouse.move(0, 0);
    await note.getByRole("button", { name: "Edit" }).focus();
    await expect(note).toHaveAttribute("data-linked", "true");
  });

  test("the legend names the three sources", async ({ page }) => {
    const legend = page.locator("[data-source-legend]");
    await expect(legend).toContainText("GitHub");
    await expect(legend).toContainText("AI suggestion");
    await expect(legend).toContainText("Mine");
  });

  test("the code is as wide in a file with notes as in one without, before and after a comment is added", async ({
    page,
  }) => {
    const edges = async (path: string) => {
      const { left, right } = await box(section(page, path));
      return { left, right };
    };
    const without = await edges("src/i18n/en.json");
    expect(await edges("src/checkout/schema.ts")).toEqual(without);

    const file = page.getByRole("region", {
      name: "Changes in src/i18n/en.json",
    });
    await file
      .getByRole("button", { name: /^Add a comment on line/ })
      .first()
      .click();
    const composer = page.getByTestId("composer");
    await composer.getByRole("textbox").first().fill("Now it has one.");
    await composer.getByRole("button", { name: "Add comment" }).click();
    await expect(file.locator("[data-note]")).toBeVisible();
    expect(await edges("src/i18n/en.json")).toEqual(without);
  });

  test("an outdated thread stays at the end of its file, labelled Outdated", async ({
    page,
  }) => {
    const outdated = section(page, "src/checkout/schema.ts").locator(
      '[data-thread-state="outdated"]',
    );
    await expect(outdated).toBeVisible();
    await expect(outdated).toContainText("Outdated");
    const code = await box(schema(page));
    expect((await box(outdated)).top).toBeGreaterThanOrEqual(code.bottom - 1);
  });

  test("the file list is a rail from 1360px and a Files button below it", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1400, height: 800 });
    await expect(page.locator("[data-files-rail]")).toBeVisible();
    await expect(page.locator("[data-files-disclosure]")).toBeHidden();
    await page.setViewportSize({ width: 1280, height: 800 });
    const disclosure = page.locator("[data-files-disclosure]");
    await expect(disclosure).toBeVisible();
    await expect(page.locator("[data-files-rail]")).toBeHidden();
    await expect(disclosure.locator("> summary")).toHaveText(/^Files \(14\)$/);
    await disclosure.locator("> summary").click();
    await expect(
      disclosure.getByRole("link", { name: /form\.tsx/ }),
    ).toBeVisible();
  });

  test("in the split layout the notes stay under their line", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /^split$/i }).click();
    await expect(
      page.locator('table[data-layout="split"]:visible').first(),
    ).toBeVisible();
    const note = page.locator("[data-note]:visible").first();
    // The row it sits under is the one just before its own table row.
    const row = await box(
      note.locator("xpath=ancestor::tr[1]/preceding-sibling::tr[1]"),
    );
    expect((await box(note)).top).toBeGreaterThanOrEqual(row.bottom - 1);
  });
});
