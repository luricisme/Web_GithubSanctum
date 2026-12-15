import { expect, test, type Page } from "@playwright/test";
import { oid } from "../support/search-nodes";
import { openThreadStrip } from "./helpers/files";
import {
  fixtureAction,
  resetStack,
  setFixturePriorReview,
} from "./helpers/stack";

// Feature 007, User Story 5: a second round (only changes since my last review), a moved PR (stale and
// not-anchored comments), and the keep-or-start-over choice. On PR F2 (lumen-works/web-app#1207).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const KEY = "lumen-works/web-app#1207";
const panel = (page: Page) => page.getByTestId("ai-run-panel");
const boxes = (page: Page, source: string) =>
  page.locator(`main article[data-source="${source}"]:visible`);

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("after an earlier review of mine the default is only the changes since it, naming its commit, and findings stay on those lines", async ({
    page,
  }) => {
    await setFixturePriorReview(KEY, oid(1));
    await page.goto(F2);
    await expect(
      panel(page).getByRole("radio", {
        name: /Only changes since my last review/,
      }),
    ).toBeChecked();
    await expect(panel(page)).toContainText(oid(1).slice(0, 7));
    await expect(
      panel(page).getByRole("radio", { name: "The whole pull request" }),
    ).not.toBeChecked();

    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    // the canned review raises one finding per file; the first file's is outside the range and is dropped
    await panel(page).getByText("Show which").click();
    await expect(panel(page).getByTestId("run-result")).toContainText(
      "2 findings were dropped",
    );
    await expect(boxes(page, "ai").first()).toBeVisible();
  });

  test("the whole pull request can still be chosen", async ({ page }) => {
    await setFixturePriorReview(KEY, oid(1));
    await page.goto(F2);
    await panel(page)
      .getByRole("radio", { name: "The whole pull request" })
      .check();
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(panel(page).getByTestId("run-result")).toContainText(
      "1 finding was dropped",
    );
  });

  test("with no earlier review there is no choice, and when its commit is gone only the whole pull request is offered, with a reason", async ({
    page,
  }) => {
    await page.goto(F2);
    await expect(
      panel(page).getByRole("button", { name: "Review with AI" }),
    ).toBeEnabled();
    await expect(
      panel(page).getByRole("radio", { name: /Only changes since/ }),
    ).toHaveCount(0);

    await setFixturePriorReview(KEY, oid(1), "gone");
    await page.reload();
    await expect(
      panel(page).getByRole("button", { name: "Review with AI" }),
    ).toBeEnabled();
    await expect(
      panel(page).getByRole("radio", { name: /Only changes since/ }),
    ).toHaveCount(0);
    await expect(panel(page)).toContainText("no longer available");
  });

  test("comments made against an earlier version are marked possibly out of date, and nothing changes by itself", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewDraft", stale: true });
    await page.goto(F2);
    await expect(
      boxes(page, "ai").first().getByText("Possibly out of date"),
    ).toBeVisible();
    await expect(
      boxes(page, "mine").first().getByText("Possibly out of date"),
    ).toBeVisible();
    const count = await page
      .locator("main article[data-source]:visible")
      .count();
    expect(count).toBe(3);
    await openThreadStrip(page);
    await expect(
      page.locator('[data-testid="possibly-stale"]:visible').first(),
    ).toBeVisible();
  });

  test("a comment whose line left the diff is listed as not anchored, can be moved to another line, and then shows", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewDraft" });
    await fixtureAction({ name: "seedBlockedComment" });
    await page.goto(F2);
    await openThreadStrip(page);
    const note = page.locator('[data-testid="not-anchored"]:visible');
    await expect(note).toBeVisible();
    await expect(page.locator("main article[data-source]:visible")).toHaveCount(
      3,
    );

    await page
      .locator('[data-testid="not-anchored"]:visible ~ div')
      .getByRole("button", { name: "Re-anchor" })
      .click();
    const form = page.locator('[data-testid="reanchor-form"]:visible');
    await form.getByLabel("New line").fill("999");
    await form.getByRole("button", { name: "Move" }).click();
    await expect(form.getByRole("alert")).toBeVisible();
    await form.getByLabel("New line").fill("2");
    await form.getByRole("button", { name: "Move" }).click();
    await expect(
      page.locator('[data-testid="not-anchored"]:visible'),
    ).toHaveCount(0);
    await expect(page.locator("main article[data-source]:visible")).toHaveCount(
      4,
    );
  });

  test("starting the AI part over never removes my own, pending or edited comments", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewDraft" });
    await page.goto(F2);
    const ai = boxes(page, "ai").first();
    await ai.getByRole("button", { name: "Edit" }).click();
    await ai.getByLabel("Comment text").fill("I reworded this one.");
    await ai.getByRole("button", { name: "Save" }).click();

    await panel(page)
      .getByRole("radio", { name: /Start the AI part over/ })
      .check();
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    await expect(boxes(page, "mine")).toHaveCount(1);
    await expect(boxes(page, "github_pending")).toHaveCount(1);
    await expect(
      page.locator('main article[data-source="ai"]', {
        hasText: "I reworded this one.",
      }),
    ).toBeVisible();
  });
});
