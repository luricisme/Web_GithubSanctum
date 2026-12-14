import { expect, test, type Page } from "@playwright/test";
import { oid } from "../support/search-nodes";
import {
  fixtureAction,
  fixtureLog,
  resetStack,
  setFixturePendingReview,
} from "./helpers/stack";

// Feature 007, User Story 4: a pending review I started on github.com comes into my draft, and is
// replaced when I submit. On PR F2 (lumen-works/web-app#1207).

const F2 = "/pr/lumen-works/web-app/1207?tab=files";
const KEY = "lumen-works/web-app#1207";
const dialog = (page: Page) => page.getByTestId("submit-dialog");
const imported = (page: Page) =>
  page.locator('main article[data-source="github_pending"]:visible');
const writes = async () =>
  (await fixtureLog()).filter(
    (entry) => entry.method !== "GET" && entry.path !== "/graphql",
  );

const pc = (n: number, body: string) => ({
  node_id: `PRRC_${n}`,
  path: "src/checkout/schema.ts",
  line: n,
  original_line: n,
  start_line: null,
  side: "RIGHT",
  body,
  commit_id: oid(1207),
});
const pending = (
  bodies = ["Started on github.com: one.", "Started on github.com: two."],
) => ({
  id: 31,
  body: "My notes from github.com.",
  comments: bodies.map((b, i) => pc(i + 1, b)),
});

test.describe("@stateful", () => {
  test.beforeEach(async () => {
    await resetStack();
    await fixtureAction({ name: "seedReviewSetup" });
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("its comments are in the draft, labelled and distinct, and a reload does not add them twice", async ({
    page,
  }) => {
    await setFixturePendingReview(KEY, pending());
    await page.goto(F2);
    await expect(imported(page)).toHaveCount(2);
    await expect(
      imported(page).first().getByText("From GitHub pending review"),
    ).toBeVisible();
    await expect(imported(page).first()).toContainText(
      "Started on github.com: one.",
    );
    await page.reload();
    await expect(imported(page)).toHaveCount(2);
    expect(await writes()).toEqual([]);
  });

  test("they can be edited and deleted like any comment, with no request to GitHub", async ({
    page,
  }) => {
    await setFixturePendingReview(KEY, pending());
    await page.goto(F2);
    const first = imported(page).first();
    await first.getByRole("button", { name: "Edit" }).click();
    await first.getByLabel("Comment text").fill("Edited here.");
    await first.getByRole("button", { name: "Save" }).click();
    await expect(first).toContainText("Edited here.");
    const second = imported(page).nth(1);
    await second.getByRole("button", { name: "Delete" }).click();
    await second.getByRole("button", { name: "Skip" }).click();
    await expect(imported(page)).toHaveCount(1);
    expect(await writes()).toEqual([]);
  });

  test("Submit says the pending review will be replaced, deletes it and posts one review with the draft", async ({
    page,
  }) => {
    await setFixturePendingReview(KEY, pending());
    await page.goto(F2);
    await expect(imported(page)).toHaveCount(2);
    const second = imported(page).nth(1);
    await second.getByRole("button", { name: "Delete" }).click();
    await second.getByRole("button", { name: "Skip" }).click();

    await page.getByTestId("submit-review").click();
    await expect(dialog(page).getByText("Comments to post (1)")).toBeVisible();
    await expect(dialog(page)).toContainText(
      "pending review on GitHub. It will be deleted and replaced",
    );
    await expect(dialog(page).getByLabel(/Summary/)).toHaveValue(
      "My notes from github.com.",
    );
    await dialog(page).getByTestId("confirm-submit").click();
    await expect(
      dialog(page).getByText("The review was posted."),
    ).toBeVisible();

    const sent = await writes();
    expect(sent.map((w) => w.method)).toEqual(["DELETE", "POST"]);
    expect(sent[0].path).toMatch(/\/reviews\/31$/);
    const body = sent[1].body as { comments: { body: string }[]; body: string };
    expect(body.comments.map((c) => c.body)).toEqual([
      "Started on github.com: one.",
    ]);
    expect(body.body).toBe("My notes from github.com.");
  });

  test("a pending review that changed on github.com while I edit is flagged and shown as different at Submit", async ({
    page,
  }) => {
    await setFixturePendingReview(KEY, pending());
    await page.goto(F2);
    await expect(imported(page)).toHaveCount(2);
    await setFixturePendingReview(
      KEY,
      pending(["Changed on GitHub meanwhile.", "Started on github.com: two."]),
    );
    await page.reload();
    await expect(
      imported(page)
        .first()
        .getByText(/Changed on github.com since it was loaded/),
    ).toBeVisible();
    await expect(imported(page).first()).toContainText(
      "Started on github.com: one.",
    );
    await page.getByTestId("submit-review").click();
    await expect(dialog(page)).toContainText(
      "It has changed since it was loaded here",
    );
  });

  test("with no pending review nothing about one is shown", async ({
    page,
  }) => {
    await fixtureAction({ name: "seedReviewDraft" });
    await page.goto(F2);
    await expect(
      page.locator("main article[data-source]").first(),
    ).toBeVisible();
    await expect(imported(page)).toHaveCount(1);
    await page.getByTestId("submit-review").click();
    await expect(dialog(page).getByText(/Comments to post/)).toBeVisible();
    await expect(dialog(page)).not.toContainText(
      "pending review on GitHub. It will be",
    );
  });
});
