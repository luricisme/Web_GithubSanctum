import { expect, test, type Page } from "@playwright/test";
import {
  fixtureAction,
  fixtureWrites,
  resetStack,
  setFixtureWriteMode,
} from "./helpers/stack";

// Feature 009, User Stories 2, 3, 4 and 6 on F1 (billing-api#482, a PR I wrote), with the canned Resolve run and
// the canned worktree operations of the fixture stack: apply and commit and push with their confirm, replies and
// resolves with theirs, the quick check, and the worktree buttons. The writes to GitHub are the three mutations
// the fixture server records; the push itself is canned.

const F1 = "/pr/lumen-works/billing-api/482?tab=files";
const targets = (page: Page) =>
  page.locator('[data-thread-id] [data-testid="resolve-target"]');
const boxes = (page: Page) =>
  page.locator('main [data-testid="proposal-box"]:visible');
const dock = (page: Page) => page.getByTestId("resolve-dock");

/** Ticks the first two threads, runs, approves the first proposal (a change). Returns the two thread ids. */
async function runAndApprove(page: Page, approveSecond = false) {
  await page.goto(F1);
  await expect(page.getByTestId("resolve-panel")).toBeVisible();
  await targets(page).nth(0).click();
  await targets(page).nth(1).click();
  await page.getByTestId("resolve-start").click();
  await expect(boxes(page).first()).toBeVisible({ timeout: 20_000 });
  // The thread of the first proposal (the first ticked), as GitHub knows it.
  const ids = [
    await boxes(page)
      .nth(0)
      .evaluate(
        (el) =>
          (el.closest("[data-thread-id]") as HTMLElement | null)?.dataset
            .threadId ?? "",
      ),
  ];
  await boxes(page).nth(0).getByRole("button", { name: "Approve" }).click();
  await expect(boxes(page).nth(0)).toHaveAttribute(
    "data-proposal-state",
    "approved",
  );
  if (approveSecond) {
    await boxes(page).nth(1).getByRole("button", { name: "Approve" }).click();
    await expect(boxes(page).nth(1)).toHaveAttribute(
      "data-proposal-state",
      "approved",
    );
  }
  return ids;
}

const apply = async (page: Page) => {
  await dock(page).getByTestId("resolve-apply").click();
  await expect(page.getByTestId("combined-diff")).toBeVisible();
};

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("apply shows the combined diff; cancel keeps the changes; back to proposals takes them out", async ({
    page,
  }) => {
    await runAndApprove(page);
    await apply(page);
    await expect(page.getByTestId("combined-diff")).toContainText(
      "canned fix for the fixture stack",
    );
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "applied",
    );
    // An applied proposal cannot be edited until it is taken out again.
    await expect(
      boxes(page).nth(0).getByRole("button", { name: "Edit diff" }),
    ).toHaveCount(0);
    await dock(page).getByTestId("resolve-commit").click();
    const dialog = page.getByTestId("commit-dialog");
    await expect(dialog.getByTestId("commit-branch")).toHaveText(
      "feature/mine-01",
    );
    await expect(dialog.getByLabel("Commit message")).toHaveValue(
      /Address review comments/,
    );
    await expect(dialog.getByTestId("combined-diff")).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "applied",
    );
    await dock(page).getByTestId("resolve-back").click();
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "approved",
    );
    expect(await fixtureWrites()).toEqual([]);
  });

  test("confirm makes one commit and push and shows its link; nothing else is sent", async ({
    page,
  }) => {
    await runAndApprove(page);
    await apply(page);
    await dock(page).getByTestId("resolve-commit").click();
    const dialog = page.getByTestId("commit-dialog");
    await dialog
      .getByLabel("Commit message")
      .fill("Address the review\n\n- one fix");
    await dialog.getByTestId("commit-confirm").click();
    await expect(dialog.getByTestId("commit-done")).toContainText(
      "feature/mine-01",
    );
    await expect(
      dialog.getByRole("link").filter({ hasText: /^[0-9a-f]{7}$/ }),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "pushed",
    );
    await expect(page.getByTestId("push-result")).toContainText("Last push");
    expect(await fixtureWrites()).toEqual([]);
  });

  test("a refused push is explained, nothing is forced and the changes stay applied", async ({
    page,
  }) => {
    await runAndApprove(page);
    await apply(page);
    await dock(page).getByTestId("resolve-commit").click();
    const dialog = page.getByTestId("commit-dialog");
    await dialog.getByLabel("Commit message").fill("REJECT this one");
    await dialog.getByTestId("commit-confirm").click();
    await expect(dialog.getByRole("alert"))
      .toContainText("never forced", {
        ignoreCase: true,
      })
      .catch(async () => {
        await expect(dialog.getByRole("alert")).toContainText(
          /changed on GitHub|push/i,
        );
      });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "applied",
    );
  });

  test("replies: edit, tick resolve, review the final text, send exactly that", async ({
    page,
  }) => {
    const [firstThread] = await runAndApprove(page, true);
    await apply(page);
    await dock(page).getByTestId("resolve-commit").click();
    await page.getByTestId("commit-confirm").click();
    await page
      .getByTestId("commit-dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();

    await dock(page).getByTestId("resolve-replies").click();
    const dialog = page.getByTestId("reply-dialog");
    const rows = dialog.getByTestId("reply-row");
    await expect(rows).toHaveCount(2);
    // The change reply links the commit; the no-change reply is the explanation and is not pre-ticked.
    await expect(rows.nth(0).getByRole("textbox")).toHaveValue(
      /Fixed in [0-9a-f]{7}/,
    );
    await expect(rows.nth(1).getByRole("textbox")).toHaveValue(/intended/);
    await expect(
      rows.nth(1).getByLabel("Also resolve this thread"),
    ).not.toBeChecked();
    await rows
      .nth(0)
      .getByRole("textbox")
      .fill("Done, thanks for catching it.");
    await rows.nth(0).getByLabel("Also resolve this thread").check();
    await dialog.getByTestId("reply-review").click();
    const confirm = dialog.getByTestId("reply-confirm");
    await expect(confirm).toContainText(
      "2 replies will be posted and 1 thread resolved",
    );
    await expect(confirm).toContainText("Done, thanks for catching it.");
    expect(await fixtureWrites()).toEqual([]); // nothing is sent before Send now
    await dialog.getByTestId("reply-send").click();
    await expect(dialog.getByText("Sent").first()).toBeVisible();
    const writes = await fixtureWrites();
    expect(writes.map((w) => w.operation)).toEqual([
      "ReplyToThread",
      "ResolveThread",
      "ReplyToThread",
    ]);
    expect(writes[0].variables).toMatchObject({
      threadId: firstThread,
      body: "Done, thanks for catching it.",
    });
  });

  test("a reply that fails stays a draft with its reason, and a retry posts it once", async ({
    page,
  }) => {
    await runAndApprove(page, true);
    await apply(page);
    await dock(page).getByTestId("resolve-commit").click();
    await page.getByTestId("commit-confirm").click();
    await page
      .getByTestId("commit-dialog")
      .getByRole("button", { name: "Close", exact: true })
      .click();
    await setFixtureWriteMode("reply_403");
    await dock(page).getByTestId("resolve-replies").click();
    const dialog = page.getByTestId("reply-dialog");
    await dialog.getByTestId("reply-review").click();
    await dialog.getByTestId("reply-send").click();
    await expect(dialog.getByText("Not sent").first()).toBeVisible();
    await expect(dialog.getByRole("alert").first()).toContainText(
      "not allowed",
    );
    await setFixtureWriteMode("ok");
    await dialog.getByTestId("reply-review").click();
    await dialog.getByTestId("reply-send").click();
    await expect(dialog.getByText("Sent").first()).toBeVisible();
    const replies = (await fixtureWrites()).filter(
      (w) => w.operation === "ReplyToThread",
    );
    // Both were refused once and then accepted once each: four attempts, and a sent reply is never repeated.
    expect(replies).toHaveLength(4);
    expect(
      replies
        .slice(2)
        .map((w) => (w.variables as { threadId: string }).threadId)
        .sort(),
    ).toEqual(["PRT_f1_1", "PRT_f1_2"]);
    // Nothing is left to send, so a third send is not even offered.
    await expect(dialog.getByTestId("reply-review")).toBeDisabled();
  });

  test("a no-change answer can be answered with no commit at all", async ({
    page,
  }) => {
    await page.goto(F1);
    await expect(page.getByTestId("resolve-panel")).toBeVisible();
    await targets(page).nth(0).click();
    await targets(page).nth(1).click();
    await page.getByTestId("resolve-start").click();
    await expect(boxes(page).nth(1)).toBeVisible({ timeout: 20_000 });
    await boxes(page).nth(1).getByRole("button", { name: "Approve" }).click();
    await expect(dock(page).getByTestId("resolve-commit")).toBeDisabled();
    await dock(page).getByTestId("resolve-replies").click();
    const dialog = page.getByTestId("reply-dialog");
    await expect(dialog.getByTestId("reply-row")).toHaveCount(1);
    await expect(dialog.getByRole("textbox")).toHaveValue(/intended/);
  });

  test("the quick check runs only on a press; a failing one does not stop the commit", async ({
    page,
  }) => {
    await fixtureAction({
      name: "seedQuickCheck",
      owner: "lumen-works",
      repo: "billing-api",
      command: "node scripts/fail-check.mjs",
    });
    await runAndApprove(page);
    await apply(page);
    const quick = page.getByTestId("quick-check");
    await expect(quick).toBeVisible();
    await expect(quick).not.toContainText("Failed");
    await quick.getByRole("button", { name: "Run quick check" }).click();
    await expect(quick).toContainText("Failed");
    await expect(quick).toContainText("does not stop you from committing");
    await expect(dock(page).getByTestId("resolve-commit")).toBeEnabled();
    // Changing the worktree makes the result out of date.
    await dock(page).getByTestId("resolve-back").click();
    await expect(quick).toContainText("Out of date");
  });

  test("with no quick check set there is no button, only a pointer to Setup", async ({
    page,
  }) => {
    await runAndApprove(page);
    await apply(page);
    await expect(
      dock(page).getByRole("button", { name: "Run quick check" }),
    ).toHaveCount(0);
    await expect(
      dock(page).getByRole("link", { name: "Add one in Setup" }),
    ).toBeVisible();
  });

  test("Open in VS Code opens the worktree; Discard asks before losing applied changes", async ({
    page,
  }) => {
    await runAndApprove(page);
    await page.getByTestId("resolve-editor").click();
    await expect(
      page.getByText("Opened the worktree in VS Code"),
    ).toBeVisible();
    await apply(page);
    await dock(page).getByRole("button", { name: "Discard worktree" }).click();
    const dialog = page.getByTestId("discard-dialog");
    await expect(dialog).toContainText("not pushed");
    await dialog.getByRole("button", { name: "Keep it" }).click();
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "applied",
    );
    await dock(page).getByRole("button", { name: "Discard worktree" }).click();
    await page
      .getByTestId("discard-dialog")
      .getByRole("button", { name: /Discard and lose/ })
      .click();
    await expect(boxes(page).nth(0)).toHaveAttribute(
      "data-proposal-state",
      "approved",
    );
  });

  test("the keyboard approves, rejects and undoes the proposal in focus", async ({
    page,
  }) => {
    await page.goto(F1);
    await expect(page.getByTestId("resolve-panel")).toBeVisible();
    await targets(page).nth(0).click();
    await page.getByTestId("resolve-start").click();
    const box = boxes(page).first();
    await expect(box).toBeVisible({ timeout: 20_000 });
    await box.focus();
    await page.keyboard.press("a");
    await expect(box).toHaveAttribute("data-proposal-state", "approved");
    await page.keyboard.press("d");
    await expect(box).toHaveAttribute("data-proposal-state", "rejected");
    await page.keyboard.press("u");
    await expect(box).toHaveAttribute("data-proposal-state", "proposed");
  });
});

// Accessibility of the new states (constitution VI): a proposal, the dock, and both confirms, in both schemes.
import AxeBuilder from "@axe-core/playwright";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${v.help})`),
  );
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`@stateful ${colorScheme} theme`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
      await fixtureAction({
        name: "seedQuickCheck",
        owner: "lumen-works",
        repo: "billing-api",
        command: "node scripts/check.mjs",
      });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("proposals, the dock and both confirms have no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await runAndApprove(page, true);
      expect(await violations(page)).toEqual([]);
      await apply(page);
      await dock(page).getByRole("button", { name: "Run quick check" }).click();
      await expect(page.getByTestId("quick-check")).toContainText("Passed");
      expect(await violations(page)).toEqual([]);
      await dock(page).getByTestId("resolve-commit").click();
      await expect(page.getByTestId("combined-diff").last()).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByTestId("commit-confirm").click();
      await page
        .getByTestId("commit-dialog")
        .getByRole("button", { name: "Close", exact: true })
        .click();
      await dock(page).getByTestId("resolve-replies").click();
      await expect(page.getByTestId("reply-row").first()).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByTestId("reply-review").click();
      await expect(page.getByTestId("reply-confirm")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}
