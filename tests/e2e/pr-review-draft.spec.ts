import { expect, test, type Page } from "@playwright/test";
import { openThreadStrip } from "./helpers/files";
import { fixtureAction, resetStack, setFixtureMode } from "./helpers/stack";

// Feature 007, User Story 2: edit in place, delete with a one-click reason and restore, add my own
// comment on a line or range. Everything is saved as I go. On a PR awaiting my review (F2).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const box = (page: Page, source: "ai" | "mine" | "github_pending") =>
  page.locator(`main article[data-source="${source}"]:visible`);
const schema = (page: Page) =>
  page.getByRole("region", { name: "Changes in src/checkout/schema.ts" });

test.describe("@stateful", () => {
  test.beforeEach(async ({ page }) => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedReviewDraft" });
    await page.goto(F2);
    await expect(box(page, "ai").first()).toBeVisible();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("edit in place keeps my text, marks it edited, and survives a reload", async ({
    page,
  }) => {
    const ai = box(page, "ai").first();
    await ai.getByRole("button", { name: "Edit" }).click();
    const field = ai.getByLabel("Comment text");
    await expect(field).toBeFocused();
    await field.fill("A better name, please.");
    await ai.getByRole("button", { name: "Save" }).click();
    await expect(ai).toContainText("A better name, please.");
    await expect(ai.getByText("Edited by you")).toBeVisible();
    await page.reload();
    await expect(box(page, "ai").first()).toContainText(
      "A better name, please.",
    );
    await expect(
      box(page, "ai").first().getByText("Edited by you"),
    ).toBeVisible();
  });

  test("leaving an edit with unsaved text asks first, and the text is kept if I say no", async ({
    page,
  }) => {
    const ai = box(page, "ai").first();
    await ai.getByRole("button", { name: "Edit" }).click();
    await ai.getByLabel("Comment text").fill("not saved yet");
    page.once("dialog", (dialog) => void dialog.dismiss());
    await ai.getByRole("button", { name: "Cancel" }).click();
    await expect(ai.getByLabel("Comment text")).toHaveValue("not saved yet");
    page.once("dialog", (dialog) => void dialog.accept());
    await ai.getByRole("button", { name: "Cancel" }).click();
    await expect(ai.getByLabel("Comment text")).toHaveCount(0);
    await expect(ai).not.toContainText("not saved yet");
  });

  test("an empty comment is refused with the field named", async ({ page }) => {
    const ai = box(page, "ai").first();
    await ai.getByRole("button", { name: "Edit" }).click();
    await ai.getByLabel("Comment text").fill("   ");
    await ai.getByRole("button", { name: "Save" }).click();
    await expect(ai.getByRole("alert")).toContainText("cannot be empty");
  });

  test("delete offers four reasons and Skip, moves the comment to the deleted list, and Restore brings it back with its edit", async ({
    page,
  }) => {
    const ai = box(page, "ai").first();
    await ai.getByRole("button", { name: "Edit" }).click();
    await ai.getByLabel("Comment text").fill("Edited before deleting.");
    await ai.getByRole("button", { name: "Save" }).click();

    await ai.getByRole("button", { name: "Delete" }).click();
    const reasons = ai.getByTestId("delete-reasons");
    for (const label of [
      "Wrong",
      "Not relevant",
      "Duplicate",
      "Too minor",
      "Skip",
    ])
      await expect(reasons.getByRole("button", { name: label })).toBeVisible();
    await reasons.getByRole("button", { name: "Duplicate" }).click();
    await expect(box(page, "ai")).toHaveCount(0);

    await openThreadStrip(page);
    const deleted = page.locator('[data-testid="deleted-list"]:visible');
    await deleted.locator("summary").click();
    await expect(deleted).toContainText("Reason: Duplicate");
    await deleted.getByRole("button", { name: "Restore" }).click();
    await expect(box(page, "ai").first()).toContainText(
      "Edited before deleting.",
    );
    await expect(
      box(page, "ai").first().getByText("Edited by you"),
    ).toBeVisible();
  });

  test("delete with no reason is fine, and my own comment is deleted the same way", async ({
    page,
  }) => {
    const mine = box(page, "mine").first();
    await mine.getByRole("button", { name: "Delete" }).click();
    await mine.getByRole("button", { name: "Skip" }).click();
    await expect(box(page, "mine")).toHaveCount(0);
    await openThreadStrip(page);
    const deleted = page.locator('[data-testid="deleted-list"]:visible');
    await deleted.locator("summary").click();
    await expect(deleted).not.toContainText("Reason:");
    await page.reload();
    await expect(box(page, "mine")).toHaveCount(0);
  });

  test("the + button on a line opens a composer; adding makes my comment and it survives a reload", async ({
    page,
  }) => {
    const before = await box(page, "mine").count();
    await schema(page)
      .getByRole("button", { name: "Add a comment on line 3" })
      .click();
    const composer = page.getByTestId("composer");
    await expect(composer).toBeVisible();
    await expect(composer.getByLabel(/Comment on line 3/)).toBeFocused();

    // empty text is refused with the field named, nothing is saved
    await composer.getByRole("button", { name: "Add comment" }).click();
    await expect(composer.getByRole("alert")).toContainText("cannot be empty");
    await composer
      .getByLabel(/Comment on line 3/)
      .fill("Why not a constant here?");
    await composer.getByRole("button", { name: "Add comment" }).click();
    await expect(composer).toHaveCount(0);
    await expect(box(page, "mine")).toHaveCount(before + 1);
    await expect(
      page.locator('main article[data-source="mine"]', {
        hasText: "Why not a constant here?",
      }),
    ).toBeVisible();

    await page.reload();
    await expect(
      page.locator('main article[data-source="mine"]', {
        hasText: "Why not a constant here?",
      }),
    ).toBeVisible();
  });

  test("shift-click on a second line makes a range, and a suggested change is offered on the new side only", async ({
    page,
  }) => {
    await schema(page)
      .getByRole("button", { name: "Add a comment on line 2" })
      .click();
    await schema(page)
      .getByRole("button", { name: "Add a comment on line 4" })
      .click({ modifiers: ["Shift"] });
    const composer = page.getByTestId("composer");
    await expect(composer.getByLabel(/Comment on lines 2 to 4/)).toBeVisible();
    await composer.getByLabel(/Comment on lines 2 to 4/).fill("Group these.");
    await composer.getByLabel("Suggest a change").check();
    await expect(
      composer.getByLabel("Replacement for the commented lines"),
    ).toBeVisible();
    await composer.getByRole("button", { name: "Add comment" }).click();
    const added = page.locator('main article[data-source="mine"]', {
      hasText: "Group these.",
    });
    await expect(added).toBeVisible();
    await expect(added.getByText("Suggested change")).toBeVisible();

    // the old side has no suggestion
    const legacy = page.getByRole("region", {
      name: "Changes in src/checkout/legacy-validate.ts",
    });
    await legacy
      .getByRole("button", { name: /Add a comment on line 1$/ })
      .first()
      .click();
    await expect(page.getByTestId("composer")).toContainText(
      "A suggested change needs a changed or added line",
    );
    await expect(
      page.getByTestId("composer").getByLabel("Suggest a change"),
    ).toHaveCount(0);
  });

  for (const layout of ["unified", "split"] as const)
    test(`dragging over line numbers comments on that range (${layout})`, async ({
      page,
    }) => {
      if (layout === "split") {
        await page.getByRole("button", { name: "split", exact: true }).click();
        await expect(
          schema(page).getByRole("columnheader", { name: "Old code" }),
        ).toBeAttached();
      }
      const number = (line: number) =>
        schema(page).getByRole("button", {
          name: `Add a comment on line ${line}`,
        });
      await number(2).last().hover();
      await page.mouse.down();
      await number(4).last().hover();
      await page.mouse.up();
      await expect(
        page.getByTestId("composer").getByLabel(/Comment on lines 2 to 4/),
      ).toBeVisible();
    });

  test("with GitHub unreachable the draft is still shown and editable, and a review says it needs GitHub", async ({
    page,
  }) => {
    await setFixtureMode("server_error");
    await page.reload();
    await expect(page.locator('[data-pr-notice="stored"]')).toBeVisible();
    const ai = box(page, "ai").first();
    await expect(ai).toBeVisible();
    await ai.getByRole("button", { name: "Edit" }).click();
    await ai.getByLabel("Comment text").fill("Edited offline.");
    await ai.getByRole("button", { name: "Save" }).click();
    await expect(ai).toContainText("Edited offline.");
    await expect(
      page.getByTestId("ai-run-panel").getByRole("alert"),
    ).toContainText(/GitHub/);
    await expect(
      page
        .getByTestId("ai-run-panel")
        .getByRole("button", { name: "Review with AI" }),
    ).toHaveCount(0);
  });

  test("two tabs editing the same comment: the second save says it changed elsewhere", async ({
    page,
    context,
  }) => {
    const other = await context.newPage();
    await other.goto(F2);
    await expect(box(other, "ai").first()).toBeVisible();

    const first = box(page, "ai").first();
    await first.getByRole("button", { name: "Edit" }).click();
    await first.getByLabel("Comment text").fill("From the first tab.");
    await first.getByRole("button", { name: "Save" }).click();
    await expect(first).toContainText("From the first tab.");

    const second = box(other, "ai").first();
    await second.getByRole("button", { name: "Edit" }).click();
    await second.getByLabel("Comment text").fill("From the second tab.");
    await second.getByRole("button", { name: "Save" }).click();
    await expect(other.getByRole("alert").first()).toContainText(
      "changed somewhere else",
    );
  });
});
