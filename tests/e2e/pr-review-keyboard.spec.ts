import { expect, test, type Page } from "@playwright/test";
import { openThreadStrip } from "./helpers/files";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 007, User Story 8: the review from the keyboard. On PR F2, with a draft of three comments.

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const boxes = (page: Page) =>
  page.locator("main article[data-comment-id]:visible");
const focusedId = (page: Page) =>
  page.evaluate(
    () =>
      document.activeElement
        ?.closest("article[data-comment-id]")
        ?.getAttribute("data-comment-id") ?? null,
  );

test.describe("@stateful", () => {
  test.beforeEach(async ({ page }) => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
    await fixtureAction({ name: "seedReviewDraft" });
    await page.goto(F2);
    await expect(boxes(page).first()).toBeVisible();
    await page.locator("body").click({ position: { x: 5, y: 5 } });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("j and k step through every comment both ways and say where the end is", async ({
    page,
  }) => {
    const ids: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("j");
      ids.push((await focusedId(page)) ?? "none");
    }
    expect(new Set(ids).size).toBe(3);
    await page.keyboard.press("j");
    await expect(
      page.getByRole("status").filter({ hasText: "This is the last comment." }),
    ).toBeAttached();
    expect(await focusedId(page)).toBe(ids[2]);
    await page.keyboard.press("k");
    expect(await focusedId(page)).toBe(ids[1]);
    await page.keyboard.press("k");
    await page.keyboard.press("k");
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "This is the first comment." }),
    ).toBeAttached();
    expect(await focusedId(page)).toBe(ids[0]);
  });

  test("j starts from what is on screen once I have scrolled away", async ({
    page,
  }) => {
    await page.keyboard.press("j");
    const first = await focusedId(page);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(boxes(page).last()).not.toBeInViewport();
    await page.keyboard.press("j");
    const nearest = await focusedId(page);
    expect(nearest).not.toBe(first);
    expect(nearest).toBe(
      await boxes(page).last().getAttribute("data-comment-id"),
    );
  });

  test("the buttons beside the tabs step through the AI comments only", async ({
    page,
  }) => {
    const nav = page.getByTestId("ai-comment-nav");
    const next = nav.getByRole("button", { name: "Next AI comment" });
    const ai = page.locator(
      'main article[data-comment-id][data-source="ai"]:visible',
    );
    const total = await ai.count();
    expect(total).toBeGreaterThan(0);
    await expect(nav).toContainText(`AI ${total}`);
    // In reach from the end of the page, and it opens a closed file.
    const file = page.locator(
      'details[data-file-path="src/checkout/schema.ts"]',
    );
    await file.evaluate((el) => ((el as HTMLDetailsElement).open = false));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(next).toBeInViewport();
    await nav.getByRole("button", { name: "Previous AI comment" }).click();
    await expect(ai.last()).toBeFocused();
    await expect(ai.last()).toBeInViewport();
    await expect(nav).toContainText(`AI ${total}/${total}`);
    await next.click();
    await expect(nav.getByRole("status")).toHaveText(
      "This is the last AI comment.",
    );
    await page.getByRole("tab", { name: "Conversation" }).click();
    await expect(nav).toBeHidden();
  });

  test("quick presses each go one AI comment further, past my own", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedLargeDraft" });
    await page.goto("/pr/harbor-co/atlas/5000?tab=files");
    await page
      .locator("[data-pr-frame][data-hydrated]")
      .waitFor({ state: "attached" });
    // In a PR this large the file of the comments starts closed; the first press opens it.
    await expect(boxes(page)).toHaveCount(0);
    const nav = page.getByTestId("ai-comment-nav");
    const next = nav.getByRole("button", { name: "Next AI comment" });
    // Every third comment of the 50 is mine, so the third AI comment is the fourth box.
    for (let i = 0; i < 3; i += 1) await next.click();
    await expect(nav).toContainText("AI 3/34");
    await expect(boxes(page).nth(3)).toBeFocused();
    await expect(boxes(page).nth(3)).toBeInViewport();
  });

  test("the focus ring is visible on the box in focus", async ({ page }) => {
    await page.keyboard.press("j");
    const outline = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return { width: style.outlineWidth, style: style.outlineStyle };
    });
    expect(outline.style).not.toBe("none");
    expect(parseFloat(outline.width)).toBeGreaterThan(0);
  });

  test("e edits and d deletes the comment in focus, with the reason choice, and u restores it", async ({
    page,
  }) => {
    await page.keyboard.press("j");
    await page.keyboard.press("e");
    const field = page.getByLabel("Comment text").first();
    await expect(field).toBeFocused();
    // typing in the box is just typing: no shortcut fires
    await field.fill("djkeu?");
    await expect(field).toHaveValue("djkeu?");
    await expect(page.getByTestId("shortcut-list")).toHaveCount(0);
    page.once("dialog", (dialog) => void dialog.accept());
    await page.keyboard.press("Escape");
    await expect(page.getByLabel("Comment text")).toHaveCount(0);

    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await page.keyboard.press("j");
    await page.keyboard.press("d");
    await expect(page.getByTestId("delete-reasons").first()).toBeVisible();
    await page.getByRole("button", { name: "Duplicate" }).first().click();
    await expect(boxes(page)).toHaveCount(2);
    await page.keyboard.press("u");
    await expect(boxes(page)).toHaveCount(3);
  });

  test("u restores a comment whose delete the server has not answered yet", async ({
    page,
  }) => {
    // Every answer is held until `u` is pressed; the restore is the action first asked for after that.
    const held = new Set<string>();
    let pressedU = false;
    let release = () => {};
    const pressed = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/pr/**", async (route) => {
      const action = route.request().headers()["next-action"];
      if (action && !pressedU) held.add(action);
      const response = await route.fetch();
      if (action) await pressed;
      await route.fulfill({ response });
    });
    await page.keyboard.press("j");
    await page.keyboard.press("d");
    await page.getByRole("button", { name: "Skip" }).first().click();
    await expect(boxes(page)).toHaveCount(2);
    await expect.poll(() => held.size).toBeGreaterThan(0);
    await page.keyboard.press("u");
    const restored = page.waitForResponse((response) => {
      const action = response.request().headers()["next-action"];
      return action !== undefined && !held.has(action);
    });
    pressedU = true;
    release();
    await expect(boxes(page)).toHaveCount(3);
    await (await restored).finished();
    // The server took it too: it is still there after a reload.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.reload();
    await expect(boxes(page)).toHaveCount(3);
  });

  test("? opens the list, Escape closes it and focus returns to its button", async ({
    page,
  }) => {
    await page.keyboard.press("?");
    const list = page.getByTestId("shortcut-list");
    await expect(list).toBeVisible();
    for (const key of ["j", "k", "e", "d", "u", "?"])
      await expect(
        list.locator("kbd").getByText(key, { exact: true }),
      ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(page.getByTestId("shortcut-help")).toBeFocused();
  });

  test("every action has a visible control that needs no shortcut", async ({
    page,
  }) => {
    await page.getByTestId("shortcut-help").click();
    await expect(page.getByTestId("shortcut-list")).toBeVisible();
    await page.keyboard.press("Escape");
    const first = boxes(page).first();
    await expect(first.getByRole("button", { name: "Edit" })).toBeVisible();
    await expect(first.getByRole("button", { name: "Delete" })).toBeVisible();
    await first.getByRole("button", { name: "Delete" }).click();
    await first.getByRole("button", { name: "Skip" }).click();
    await openThreadStrip(page);
    const deleted = page.locator('[data-testid="deleted-list"]:visible');
    await deleted.locator("summary").click();
    await expect(
      deleted.getByRole("button", { name: "Restore" }),
    ).toBeVisible();
  });
});
