import { expect, test } from "@playwright/test";
import { fixtureAction, resetStack } from "./helpers/stack";

// Feature 007 (spec FR-016): a draft with unsent comments is kept read-only after its PR closed.

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("with no kept draft the inbox has no link and the page says there is none", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: /Drafts of closed PRs/ }),
    ).toHaveCount(0);
    await page.goto("/drafts");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Drafts of closed pull requests",
      }),
    ).toBeVisible();
    await expect(page.getByText(/No drafts are kept/)).toBeVisible();
  });

  test("the inbox links to the kept draft, which is readable and copyable but cannot be sent, and Discard removes it", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedClosedDraft" });
    await page.goto("/");
    const link = page.getByRole("link", { name: "Drafts of closed PRs (1)" });
    await expect(link).toBeVisible();
    await link.click();

    const draft = page.getByTestId("closed-draft");
    await expect(draft).toContainText("lumen-works/billing-api#4040");
    await expect(draft).toContainText("20 days left");
    await expect(draft).toContainText("Rename this before it ships.");
    await expect(draft).toContainText("Is this call needed on every request?");
    // nothing here can be sent or edited
    await expect(
      draft.getByRole("button", { name: /Submit|Edit|Delete|Review/ }),
    ).toHaveCount(0);
    await expect(draft.locator("textarea")).toHaveCount(0);

    page.once("dialog", (dialog) => {
      expect(dialog.message()).toContain("2 unsent comments");
      void dialog.accept();
    });
    await draft.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByText(/No drafts are kept/)).toBeVisible();
    await page.goto("/");
    await expect(
      page.getByRole("link", { name: /Drafts of closed PRs/ }),
    ).toHaveCount(0);
  });

  test("a PR that ended while I had unsent comments keeps them read-only", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedEndedPrDraft" });
    // F4 (harbor-co/atlas#475) is merged in the fixture: opening it finds it ended.
    await page.goto("/pr/harbor-co/atlas/475");
    await expect(page.locator('[data-pr-state="not_tracked"]')).toBeVisible();
    await page.goto("/");
    await page.getByRole("link", { name: "Drafts of closed PRs (1)" }).click();
    const draft = page.getByTestId("closed-draft");
    await expect(draft).toContainText("harbor-co/atlas#475");
    await expect(draft).toContainText("Remember to invalidate on zoom.");
    await expect(draft).toContainText("30 days left");
  });
});
