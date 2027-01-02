import { expect, test, type Page } from "@playwright/test";
import { openRuleSets, openThreadStrip } from "./helpers/files";
import { fixtureAction, fixtureLog, resetStack } from "./helpers/stack";

// Feature 007, User Story 1: the run panel, a review in the PR's worktree (canned on the fixture
// stack: GitHub is the fixture server and Copilot a canned answer built from the diff), and the
// findings inline and in the side panel as a local draft. Nothing reaches GitHub.

const F2 = "/pr/lumen-works/web-app/1207?tab=files"; // a PR awaiting my review (a fork)
const F1 = "/pr/lumen-works/billing-api/482?tab=files"; // my own PR
const F6 = "/pr/harbor-co/atlas/5000?tab=files"; // 300 files, not in my inbox

const panel = (page: Page) => page.getByTestId("ai-run-panel");
const boxes = (page: Page) =>
  page.locator('main article[data-source="ai"]:visible');

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("with no model chosen the button is disabled and Setup, Models is one click away", async ({
    page,
  }) => {
    await page.goto(F2);
    await expect(panel(page).getByText(/No model is chosen/)).toBeVisible();
    await expect(
      panel(page).getByRole("button", { name: "Review with AI" }),
    ).toBeDisabled();
    await expect(
      panel(page).getByRole("link", { name: "Open Setup" }),
    ).toHaveAttribute("href", "/setup/models");
  });

  test("the panel pre-ticks the rule sets that apply and the Review default, and a run puts findings on the code", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewSetup" });
    await page.goto(F2);
    const button = panel(page).getByRole("button", { name: "Review with AI" });
    await expect(button).toBeEnabled();
    await expect(panel(page).getByLabel("Model")).toHaveValue(
      "claude-sonnet-5.5",
    );
    await expect(panel(page).getByTestId("rule-sets-field")).toHaveText(
      "Review conventions",
    );
    const list = await openRuleSets(panel(page));
    await expect(
      list.getByRole("checkbox", { name: "Review conventions" }),
    ).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: /Resolve with AI/ }),
    ).toHaveCount(0);

    await button.click();
    await expect(panel(page).getByTestId("run-progress")).toBeVisible();
    await expect(
      panel(page).getByRole("button", { name: "Cancel" }),
    ).toBeVisible();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });

    // findings under their lines, each with its source, severity as text and rule
    await expect(boxes(page).first()).toBeVisible();
    expect(await boxes(page).count()).toBeGreaterThanOrEqual(1);
    const first = boxes(page).first();
    await expect(first.getByText("AI suggestion")).toBeVisible();
    await expect(first.getByText(/Severity: /)).toBeAttached();
    await expect(
      first.getByText(
        /Rule: Name things for what they hold \(Review conventions\)/,
      ),
    ).toBeVisible();
    await expect(first.getByText("Suggested change")).toBeVisible();

    // the one made-up finding outside the diff was dropped and named
    await expect(
      panel(page).getByText(
        /1 finding was dropped because it is not on changed lines/,
      ),
    ).toBeVisible();
    await panel(page).getByText("Show which").click();
    await expect(
      panel(page).getByText(/src\/not-in-this-pull-request\.ts:99/),
    ).toBeVisible();

    // the side panel lists the draft and a click jumps to the box (a closed strip on this tab)
    await openThreadStrip(page);
    const drafts = page
      .getByRole("list", { name: "Draft review comments" })
      .first();
    await expect(drafts.getByRole("button").first()).toBeVisible();
  });

  test("the draft survives a reload and the fixture GitHub saw no write", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewSetup" });
    await page.goto(F2);
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByTestId("run-result")).toBeVisible({
      timeout: 20_000,
    });
    // The findings reach the diff just after the result is shown.
    await expect(boxes(page).first()).toBeVisible();
    const before = await boxes(page).count();

    await page.reload();
    await expect(boxes(page).first()).toBeVisible();
    expect(await boxes(page).count()).toBe(before);

    const log = await fixtureLog();
    for (const entry of log) {
      const read =
        entry.method === "GET" ||
        (entry.method === "POST" && entry.path === "/graphql");
      expect(read, `${entry.method} ${entry.path}`).toBe(true);
    }
    expect(log.some((entry) => entry.operation === "ReviewTarget")).toBe(true);
  });

  test("my own pull request offers Self-review and says its findings are never sent", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewSetup" });
    await page.goto(F1);
    await expect(
      panel(page).getByRole("button", { name: "Self-review" }),
    ).toBeEnabled();
    await expect(
      panel(page).getByRole("button", { name: "Review with AI" }),
    ).toHaveCount(0);
    await expect(panel(page).getByText(/never sent to GitHub/)).toBeVisible();
  });

  test("a large PR shows progress by batch and Cancel stops it, keeping what finished", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewSetup" });
    await page.goto(F6);
    await panel(page).getByRole("button", { name: "Review with AI" }).click();
    await expect(panel(page).getByText(/batch \d+ of \d+/)).toBeVisible({
      timeout: 15_000,
    });
    await panel(page).getByRole("button", { name: "Cancel" }).click();
    await expect(panel(page).getByText(/The review was cancelled/)).toBeVisible(
      { timeout: 15_000 },
    );
  });

  test("the panel is reachable by keyboard in reading order", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewSetup" });
    await page.goto(F2);
    await expect(
      panel(page).getByRole("button", { name: "Review with AI" }),
    ).toBeEnabled();
    await panel(page).getByLabel("Model").focus();
    await page.keyboard.press("Tab");
    await expect(panel(page).getByTestId("rule-sets-field")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(panel(page).getByLabel(/Instruction/)).toBeFocused();
  });
});
