import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 008, User Story 2 (specs/008-design-refresh/contracts/margin-notes.md): on the changed files
// of a PR, comments and AI findings sit in a margin beside their lines, joined to them by a thin line,
// with ranges marked and the AI controls on one row. F2 (lumen-works/web-app#1207) with the seeded
// review draft: three notes on consecutive lines of schema.ts, GitHub threads on form.tsx and
// validation.ts, and one outdated thread.
//
// Stateful: it seeds the shared database, so it runs alone (and see inbox.spec.ts on why PR pages are
// kept out of the parallel half).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const schema = (page: Page) =>
  page.getByRole("region", { name: "Changes in src/checkout/schema.ts" });
const section = (page: Page, path: string) =>
  page.locator(`[data-file-path="${path}"]`).locator("xpath=..");

const box = (locator: Locator) =>
  locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });

test.describe("@stateful margin notes", () => {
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

  test("the first changed line is on the first screen, with the AI controls on one row", async ({
    page,
  }) => {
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

      // The four main controls of the toolbar share one row from 1024px.
      const toolbar = page.locator("[data-ai-toolbar]");
      const ys = await toolbar
        .locator(
          "select, input[type=checkbox], textarea, button:has-text('Review with AI'), button:has-text('Self-review')",
        )
        .evaluateAll((els) =>
          els
            .filter((el) => el.getBoundingClientRect().height > 0)
            .map((el) => Math.round(el.getBoundingClientRect().top)),
        );
      expect(
        Math.max(...ys) - Math.min(...ys),
        "the main controls sit on one row",
      ).toBeLessThanOrEqual(24);
    }
  });

  test("each note is level with its line or moved down only to clear the one above, and none overlap", async ({
    page,
  }) => {
    const notes = schema(page)
      .locator("xpath=ancestor::*[@data-has-notes][1]")
      .locator("[data-note][data-note-n]");
    const count = await notes.count();
    expect(count).toBeGreaterThanOrEqual(3);
    const boxes = [];
    for (let i = 0; i < count; i += 1) {
      const note = notes.nth(i);
      const id = await note.getAttribute("data-note");
      const row = schema(page).locator(`tr[data-range-first~="${id}"]`);
      const rowBox = await box(row);
      const noteBox = await box(note);
      // Never above its line by more than a sliver; the first sits level with it.
      expect(
        noteBox.top,
        `note ${id} not above its line`,
      ).toBeGreaterThanOrEqual(rowBox.top - 4);
      boxes.push({
        id,
        n: Number(await note.getAttribute("data-note-n")),
        ...noteBox,
        rowTop: rowBox.top,
      });
      // It is to the right of the code.
      const code = await box(schema(page));
      expect(noteBox.left).toBeGreaterThanOrEqual(code.right - 1);
    }
    boxes.sort((x, y) => x.n - y.n);
    expect(Math.abs(boxes[0].top - boxes[0].rowTop)).toBeLessThanOrEqual(4);
    for (let i = 1; i < boxes.length; i += 1)
      expect(
        boxes[i].top,
        "no overlap with the note above",
      ).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 1);
  });

  test("the number on the code row equals the number on the note, with a label and a source word", async ({
    page,
  }) => {
    const notes = schema(page)
      .locator("xpath=ancestor::*[@data-has-notes][1]")
      .locator("[data-note][data-note-n]");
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
    const text = await schema(page)
      .locator("xpath=ancestor::*[@data-has-notes][1]")
      .innerText();
    expect(text).toMatch(/AI suggestion/);
    expect(text).toMatch(/Mine|my comment/i);
  });

  test("a note about two lines marks both rows, spans them with a bracket and says Lines N to M", async ({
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
    // One bracket spans exactly the two rows.
    const bracket = page.locator(
      `svg[data-leaders] path[data-bracket="${id}"]`,
    );
    await expect(bracket).toHaveCount(1);
    const first = await box(
      schema(page).locator(`tr[data-range-first~="${id}"]`),
    );
    const last = await box(
      schema(page).locator(`tr[data-range-last~="${id}"]`),
    );
    const b = await box(bracket);
    expect(Math.abs(b.top - first.top)).toBeLessThanOrEqual(6);
    expect(Math.abs(b.bottom - last.bottom)).toBeLessThanOrEqual(6);
  });

  test("hovering or focusing a note links its rows, and a row links its note, by more than colour", async ({
    page,
  }) => {
    const note = page.locator('[data-note][data-note-source="ai"]').first();
    const id = (await note.getAttribute("data-note"))!;
    const before = await note.evaluate(
      (el) => getComputedStyle(el).borderTopColor,
    );
    const lineBefore = await page
      .locator(`svg[data-leaders] path[data-leader="${id}"]`)
      .evaluate((el) => getComputedStyle(el).strokeWidth);
    await note.hover();
    await expect(
      schema(page).locator(`tr[data-range~="${id}"]`).first(),
    ).toHaveAttribute("data-linked", "true");
    await expect(note).toHaveAttribute("data-linked", "true");
    expect(
      await note.evaluate((el) => getComputedStyle(el).borderTopColor),
    ).not.toBe(before);
    expect(
      await page
        .locator(`svg[data-leaders] path[data-leader="${id}"]`)
        .evaluate((el) => getComputedStyle(el).strokeWidth),
    ).not.toBe(lineBefore);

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

  test("a file with no note uses the full width, a file with notes reserves the margin", async ({
    page,
  }) => {
    const withNotes = section(page, "src/checkout/schema.ts");
    const without = section(page, "src/checkout/types.ts");
    await expect(withNotes).toHaveAttribute("data-has-notes", "");
    await expect(without).not.toHaveAttribute("data-has-notes", "");
    const wide = (await box(without.locator("details").first())).right;
    const narrow = (await box(withNotes.locator("details").first())).right;
    expect(wide, "the card without notes is wider").toBeGreaterThan(
      narrow + 100,
    );
  });

  test("an outdated thread stays in its file's margin, labelled Outdated, with no thin line", async ({
    page,
  }) => {
    const outdated = schema(page)
      .locator("xpath=ancestor::*[@data-has-notes][1]")
      .locator('[data-thread-state="outdated"]');
    await expect(outdated).toBeVisible();
    await expect(outdated).toContainText("Outdated");
    const id = await outdated.getAttribute("data-thread-id");
    await expect(
      page.locator(`svg[data-leaders] path[data-leader="${id}"]`),
    ).toHaveCount(0);
    const code = await box(schema(page));
    expect((await box(outdated)).left).toBeGreaterThanOrEqual(code.right - 1);
  });

  test("below 1024px notes fold under their line in line order, with their numbers and no thin lines", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await expect(page.locator("svg[data-leaders]:visible")).toHaveCount(0);
    const notes = schema(page)
      .locator("xpath=ancestor::*[@data-has-notes][1]")
      .locator("[data-note]:visible");
    const tops = await notes.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().top),
    );
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    await expect(
      notes.first().locator("[data-note-marker]").first(),
    ).toHaveText(/^\d+$/);
    // Each note sits below the row it is about, not beside it.
    const id = (await notes.first().getAttribute("data-note"))!;
    const row = await box(schema(page).locator(`tr[data-range-last~="${id}"]`));
    expect((await box(notes.first())).top).toBeGreaterThanOrEqual(
      row.bottom - 1,
    );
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
    await expect(disclosure.locator("summary")).toHaveText(/^Files \(14\)$/);
    await disclosure.locator("summary").click();
    await expect(
      disclosure.getByRole("link", { name: /src\/checkout\/form\.tsx/ }),
    ).toBeVisible();
  });

  test("in the split layout the notes stay under their line", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /^split$/i }).click();
    await expect(
      page.locator('table[data-layout="split"]:visible').first(),
    ).toBeVisible();
    await expect(page.locator("svg[data-leaders]:visible")).toHaveCount(0);
    const note = page.locator("[data-note]:visible").first();
    // The row it sits under is the one just before its own table row.
    const row = await box(
      note.locator("xpath=ancestor::tr[1]/preceding-sibling::tr[1]"),
    );
    expect((await box(note)).top).toBeGreaterThanOrEqual(row.bottom - 1);
  });

  test("a note stays in view beside a range taller than itself (sticky inside the range)", async ({
    page,
  }) => {
    const card = page.locator("[data-note][data-note-n]").first();
    // Sticky inside a box as tall as the range, so it follows the range while any of it is on screen.
    expect(await card.evaluate((el) => getComputedStyle(el).position)).toBe(
      "sticky",
    );
    const box = await card.evaluate((el) => {
      const lift = el.parentElement!.getBoundingClientRect();
      return { lift: lift.height, card: el.getBoundingClientRect().height };
    });
    expect(box.lift).toBeGreaterThanOrEqual(box.card);
  });
});
