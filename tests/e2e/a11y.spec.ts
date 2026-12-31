import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/hydrated";
import { openThreadStrip } from "./helpers/files";
import { openInbox, withNewActivity, openF1 } from "./helpers/new-activity";
import {
  showPartial,
  showRateLimitedError,
  showStoredCopy,
} from "./helpers/pr-states";
import {
  clearFixtureDesktop,
  clearFixtureJira,
  fixtureAction,
  resetStack,
  setFixtureDesktop,
  setFixtureJira,
  setFixturePendingReview,
  setFixturePriorReview,
} from "./helpers/stack";
import { oid } from "../support/search-nodes";
import { PR_VIEWS, SCHEMES, VIEWS } from "./helpers/views";

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// One line per offending node: rule id, selector and what to fix (FR-021).
async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return results.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${v.help})`),
  );
}

// The figure loads after the page; test the drawing, not the empty box.
async function settled(page: Page, figures: number) {
  if (figures > 0) {
    await expect(page.locator("[data-hairline-figure]")).toHaveAttribute(
      "data-state",
      "ready",
    );
  }
}

for (const colorScheme of SCHEMES) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });

    for (const view of [...VIEWS, ...PR_VIEWS]) {
      test(`${view.path} has no WCAG 2.2 AA violations (FR-022)`, async ({
        page,
      }) => {
        await page.goto(view.path);
        await settled(page, view.figures);
        expect(await violations(page)).toEqual([]);
      });
    }
  });
}

// The first-start screen of the desktop app (feature 014): empty, with an error, and with GitHub saved.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, first start`, () => {
    test.use({ colorScheme });
    test.beforeEach(() => setFixtureDesktop());
    test.afterEach(() => clearFixtureDesktop());

    test("the first-start screen has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      for (const width of [375, 768, 1280]) {
        setFixtureDesktop({});
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/welcome");
        expect(await violations(page), `empty at ${width}`).toEqual([]);

        await page.getByRole("button", { name: "Save GitHub" }).click();
        await expect(page.getByText("Enter the GitHub token.")).toBeVisible();
        expect(await violations(page), `error at ${width}`).toEqual([]);

        await page.getByLabel("GitHub token").fill("fixture-key-github");
        await page.getByRole("button", { name: "Save GitHub" }).click();
        await expect(page.getByText(/^Connected as/)).toBeVisible();
        expect(await violations(page), `saved at ${width}`).toEqual([]);
      }
    });

    test("Connections with its key forms has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      for (const width of [375, 768, 1280]) {
        // GitHub saved, the other forms open, then the dialog that asks before a removal.
        setFixtureDesktop({ github: { token: "fixture-key-github" } });
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/setup/connections");
        await expect(page.locator("[data-connection-pending]")).toHaveCount(0);
        await expect(page.getByLabel("Jira API token")).toBeVisible();
        expect(await violations(page), `forms at ${width}`).toEqual([]);

        await page
          .getByRole("button", { name: "Remove the GitHub key" })
          .click();
        await expect(page.getByRole("dialog")).toBeVisible();
        expect(await violations(page), `dialog at ${width}`).toEqual([]);
      }
    });

    test("Schedule in the desktop app has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      for (const width of [375, 768, 1280]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto("/setup/schedule");
        await expect(
          page.getByText("Open the window at sign-in"),
        ).toBeVisible();
        expect(await violations(page), `at ${width}`).toEqual([]);
      }
    });
  });
}

// The panel is a closed <details> below 1024 px: check it open too, and with an entry jumped to.
for (const colorScheme of SCHEMES) {
  test.describe(`${colorScheme} theme, thread panel open`, () => {
    test.use({ colorScheme });

    test("the panel open, and after a jump, has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await page.goto("/pr/lumen-works/billing-api/482");
      const summary = page.getByText(/^Threads and comments \(\d+\)$/);
      if (await summary.isVisible()) await summary.click();
      await page.getByRole("button", { name: "All", exact: true }).click();
      expect(await violations(page)).toEqual([]);

      await page
        .getByRole("button", { name: /src\/proration\/calc\.ts:8 / })
        .click();
      await expect(page.locator("[data-current]")).toBeFocused();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// New-activity badges in the inbox and New markers in the PR (feature 004). They need the stack's
// database changed, so they run with the stateful tests.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, new activity`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the inbox with badges has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await fixtureAction({ name: "openAll" });
      await openInbox(page);
      await expect(page.locator("[data-new-badge]").first()).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test("the PR with New markers has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await withNewActivity(page);
      await openF1(page);
      await expect(
        page.locator("[data-new-marker]:visible").first(),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// The honest states of feature 004 (US5): the stored copy, the partial notice and the error with no
// copy. They put the fixture GitHub in a failing mode, so they run with the stateful tests.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, PR states`, () => {
    test.use({ colorScheme });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the stored copy with its notice has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await showStoredCopy(page);
      expect(await violations(page)).toEqual([]);
    });

    test("the partial notice has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await showPartial(page);
      expect(await violations(page)).toEqual([]);
    });

    test("a rate-limited error with no copy has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await showRateLimitedError(page);
      expect(await violations(page)).toEqual([]);
    });
  });
}

test.describe("forced colors", () => {
  test.use({ forcedColors: "active" });

  test("state badges keep their text and a visible border (SC-006)", async ({
    page,
  }) => {
    await page.goto("/");
    // The top bar has list items too (feature 008): look in the pull request list.
    const badge = page
      .getByRole("list", { name: "Pull requests" })
      .getByRole("listitem")
      .first()
      .locator('[data-slot="badge"]')
      .first();
    await expect(badge).toBeVisible();
    for (const text of ["Failing", "Changes requested"]) {
      await expect(page.getByText(new RegExp(text)).first()).toBeVisible();
    }
    const border = await badge.evaluate(
      (el) => getComputedStyle(el).borderTopWidth,
    );
    expect(parseFloat(border)).toBeGreaterThan(0);
    const selected = await page
      .getByRole("tab", { name: "My PRs" })
      .evaluate((el) => getComputedStyle(el).textDecorationLine);
    expect(selected).toContain("underline");
  });
});

// Feature 007: the AI run panel and the draft review boxes (spec SC-011). They need the stack's
// database changed, so they run with the stateful tests.
const REVIEW_PAGE = "/pr/lumen-works/web-app/1207?tab=files";
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, AI review`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
      await fixtureAction({ name: "seedReviewDraft" });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the panel, the draft boxes and a running review have no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await page.goto(REVIEW_PAGE);
      const panel = page.getByTestId("ai-run-panel");
      await expect(panel).toHaveAttribute("data-state", "ready");
      await expect(
        page.locator("main article[data-source]").first(),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);

      await panel.getByRole("button", { name: "Review with AI" }).click();
      await expect(panel.getByTestId("run-progress")).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await expect(panel.getByTestId("run-result")).toBeVisible({
        timeout: 20_000,
      });
      expect(await violations(page)).toEqual([]);
    });
  });
}

// Feature 007: composing, editing, deleting and the closed drafts page, in both themes.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, editing a draft`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
      await fixtureAction({ name: "seedReviewDraft" });
      await fixtureAction({ name: "seedClosedDraft" });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the composer, an edit in place, the delete reasons and the deleted list have no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await page.goto(REVIEW_PAGE);
      const ai = page.locator('main article[data-source="ai"]:visible').first();
      await expect(ai).toBeVisible();

      await ai.getByRole("button", { name: "Edit" }).click();
      expect(await violations(page)).toEqual([]);
      await ai.getByRole("button", { name: "Cancel" }).click();

      await ai.getByRole("button", { name: "Delete" }).click();
      expect(await violations(page)).toEqual([]);
      await ai.getByRole("button", { name: "Duplicate" }).click();
      await openThreadStrip(page);
      await page
        .locator('[data-testid="deleted-list"]:visible summary')
        .click();
      expect(await violations(page)).toEqual([]);

      await page
        .getByRole("region", { name: "Changes in src/checkout/schema.ts" })
        .getByRole("button", { name: "Add a comment on line 3" })
        .click();
      await expect(page.getByTestId("composer")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test("the closed drafts page has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await page.goto("/drafts");
      await expect(page.getByTestId("closed-draft")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// Feature 007: the Submit dialog, with comments, a blocked comment and after the review was posted.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, Submit review`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
      await fixtureAction({ name: "seedReviewDraft" });
      await fixtureAction({ name: "seedBlockedComment" });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("the dialog has no WCAG 2.2 AA violations, blocked, ready and done", async ({
      page,
    }) => {
      await page.goto(REVIEW_PAGE);
      await expect(
        page.locator("main article[data-source]").first(),
      ).toBeVisible();
      await page.getByTestId("submit-review").click();
      const dialog = page.getByTestId("submit-dialog");
      await expect(dialog.getByTestId("blocked-list")).toBeVisible();
      expect(await violations(page)).toEqual([]);

      await dialog.getByRole("button", { name: "Drop" }).click();
      await expect(dialog.getByTestId("blocked-list")).toHaveCount(0);
      await dialog.getByRole("radio", { name: "Request changes" }).check();
      expect(await violations(page)).toEqual([]);

      await dialog.getByTestId("confirm-submit").click();
      await expect(dialog.getByText("The review was posted.")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// Feature 007: the remaining review states (a pending review, a re-review with stale and not-anchored
// comments, a self-review, Save as rule and the shortcut list), in both themes.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, more review states`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
      await fixtureAction({ name: "seedReviewSetup" });
    });
    test.afterEach(async () => {
      await resetStack();
    });

    test("a pending review's comments and the replace notice have no violations", async ({
      page,
    }) => {
      await setFixturePendingReview("lumen-works/web-app#1207", {
        id: 31,
        body: "Notes",
        comments: [1, 2].map((n) => ({
          node_id: `PRRC_${n}`,
          path: "src/checkout/schema.ts",
          line: n,
          original_line: n,
          start_line: null,
          side: "RIGHT",
          body: `Started on github.com: ${n}.`,
          commit_id: oid(1207),
        })),
      });
      await page.goto(REVIEW_PAGE);
      await expect(
        page.locator('main article[data-source="github_pending"]').first(),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.getByTestId("submit-review").click();
      await expect(page.getByTestId("submit-dialog")).toContainText(
        "pending review on GitHub",
      );
      expect(await violations(page)).toEqual([]);
    });

    test("a re-review with stale and not-anchored comments has no violations", async ({
      page,
    }) => {
      await setFixturePriorReview("lumen-works/web-app#1207", oid(1));
      await fixtureAction({ name: "seedReviewDraft", stale: true });
      await fixtureAction({ name: "seedBlockedComment" });
      await page.goto(REVIEW_PAGE);
      await expect(
        page.getByRole("radio", { name: /Only changes since my last review/ }),
      ).toBeChecked();
      await openThreadStrip(page);
      await expect(
        page.locator('[data-testid="not-anchored"]:visible'),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page
        .locator('[data-testid="not-anchored"]:visible ~ div')
        .getByRole("button", { name: "Re-anchor" })
        .click();
      expect(await violations(page)).toEqual([]);
    });

    test("a self-review has no violations", async ({ page }) => {
      await page.goto("/pr/lumen-works/billing-api/482?tab=files");
      await page
        .getByTestId("ai-run-panel")
        .getByRole("button", { name: "Self-review" })
        .click();
      await expect(page.getByTestId("run-result")).toBeVisible({
        timeout: 20_000,
      });
      expect(await violations(page)).toEqual([]);
    });

    test("Save as rule and the shortcut list have no violations", async ({
      page,
    }) => {
      await fixtureAction({ name: "seedReviewDraft" });
      await page.goto(REVIEW_PAGE);
      const ai = page.locator('main article[data-source="ai"]:visible').first();
      await ai.getByRole("button", { name: "Save as rule" }).click();
      await expect(page.getByTestId("save-as-rule")).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page
        .getByTestId("save-as-rule")
        .getByRole("button", { name: "Continue" })
        .click();
      await expect(
        page.getByTestId("save-as-rule").getByLabel("Title"),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.keyboard.press("Escape");

      await page.getByTestId("shortcut-help").click();
      await expect(page.getByTestId("shortcut-list")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}

// Feature 011: the Jira row, the per-repository checkbox (enabled and locked), and the run panel with the
// keys line and the result of a run.
for (const colorScheme of SCHEMES) {
  test.describe(`@stateful ${colorScheme} theme, linked issues`, () => {
    test.use({ colorScheme });
    test.beforeEach(async () => {
      await resetStack();
      clearFixtureJira();
    });
    test.afterAll(async () => {
      await resetStack();
      clearFixtureJira();
    });

    for (const mode of ["connected", "not_configured"] as const) {
      test(`Connections and Repositories with Jira ${mode} have no WCAG 2.2 AA violations`, async ({
        page,
      }) => {
        setFixtureJira(mode);
        await page.goto("/setup/connections");
        await expect(
          page.getByRole("region", { name: "Jira", exact: true }),
        ).toContainText(
          mode === "connected" ? "Connected as" : "Not connected",
        );
        expect(await violations(page)).toEqual([]);

        await page.goto("/setup/repositories");
        await page.getByRole("button", { name: "lumen-works" }).click();
        const box = page
          .getByRole("checkbox", { name: "Fetch linked Jira issues" })
          .first();
        await expect(box).toBeVisible();
        if (mode === "not_configured") await expect(box).toBeDisabled();
        expect(await violations(page)).toEqual([]);
        // the box is reachable and shows a visible focus ring when enabled
        if (mode === "connected") {
          await box.focus();
          await expect(box).toBeFocused();
        }
      });
    }

    test("the run panel with the keys line and the result of a run has no WCAG 2.2 AA violations", async ({
      page,
    }) => {
      await fixtureAction({ name: "seedReviewSetup" });
      await fixtureAction({ name: "seedLinkedIssues" });
      await page.goto("/pr/lumen-works/web-app/1207?tab=files");
      await expect(page.getByTestId("linked-issues-line")).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page
        .getByTestId("ai-run-panel")
        .getByRole("button", { name: "Review with AI" })
        .click();
      await expect(page.getByTestId("linked-issues-result")).toBeVisible({
        timeout: 20_000,
      });
      expect(await violations(page)).toEqual([]);
    });
  });
}
