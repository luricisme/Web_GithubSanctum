import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/hydrated";
import { resetStack } from "./helpers/stack";

// The Rule sets section (specs/006-setup-rules-models). These tests change the stored rule sets, so
// they run one at a time after the read-only tests and start from a re-seeded database.

test.beforeEach(async () => {
  await resetStack({ empty: true });
});

// Leave the seeded state behind for the tests that run after this file.
test.afterAll(async () => {
  await resetStack();
});

const row = (page: Page, name: string) =>
  page.locator(`[data-rule-set="${name}"]`);

async function createSet(page: Page, name: string) {
  await page.goto("/setup/rule-sets");
  await page.getByLabel("New rule set").fill(name);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function addRule(
  page: Page,
  title: string,
  severity: string,
  extra: { files?: string } = {},
) {
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Default severity").selectOption(severity);
  if (extra.files) await page.getByLabel(/Files it covers/).fill(extra.files);
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.locator(`[data-rule="${title}"]`)).toBeVisible();
}

test("an empty Rule sets section explains itself, with one figure @stateful", async ({
  page,
}) => {
  await page.goto("/setup/rule-sets");
  await expect(
    page.getByRole("heading", { level: 1, name: "Rule sets" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No rule sets yet" }),
  ).toBeVisible();
  await expect(page.getByLabel("New rule set")).toBeVisible();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

test("creates a set with three rules, one per severity, one with a file scope @stateful", async ({
  page,
}) => {
  await createSet(page, "Mine");
  await expect(page.getByText("This rule set has no rules yet.")).toBeVisible();
  await addRule(page, "Blocker rule", "blocker");
  await addRule(page, "Major rule", "major", { files: "*.groovy\nsrc/api/**" });
  await addRule(page, "Nit rule", "nit");
  const major = page.locator('[data-rule="Major rule"]');
  await expect(major).toContainText("Files: *.groovy, src/api/**");
  await expect(page.locator('[data-rule="Blocker rule"]')).toContainText(
    "All files",
  );
});

test("a rule form names each wrong field and saves nothing @stateful", async ({
  page,
}) => {
  await createSet(page, "Forms");
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(page.getByText("Enter a title.")).toBeVisible();
  await expect(
    page.getByText("Choose blocker, major, minor or nit."),
  ).toBeVisible();
  await page.getByLabel("Title").fill("Has title");
  await page.getByLabel("Default severity").selectOption("minor");
  await page.getByLabel(/Files it covers/).fill("../escape");
  await page.getByRole("button", { name: "Add rule" }).click();
  await expect(
    page.getByText('A file pattern cannot contain "..".'),
  ).toBeVisible();
  // The form has unsaved text, so Cancel asks before it discards.
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("This rule set has no rules yet.")).toBeVisible();
});

test("refuses a taken name, duplicates, disables the copy and deletes with a confirmation @stateful", async ({
  page,
}) => {
  await createSet(page, "Alpha");
  await addRule(page, "R1", "major");
  await addRule(page, "R2", "minor");
  await page.goto("/setup/rule-sets");
  await page.getByLabel("New rule set").fill("alpha");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(
    page.getByText("That name is already used by another rule set."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Duplicate Alpha" }).click();
  await expect(row(page, "Alpha (copy)")).toBeVisible();
  await expect(row(page, "Alpha (copy)")).toContainText("2 rules");

  await page.getByRole("switch", { name: "Alpha (copy) on" }).click();
  await expect(row(page, "Alpha (copy)")).toContainText("Off");

  await page
    .getByRole("button", { name: "Delete rule set Alpha", exact: true })
    .click();
  await expect(page.locator("[data-delete-confirm]")).toContainText(
    'Delete "Alpha" and its 2 rules?',
  );
  await page
    .locator("[data-delete-confirm]")
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(row(page, "Alpha")).toBeVisible();

  await page
    .getByRole("button", { name: "Delete rule set Alpha", exact: true })
    .click();
  await page
    .locator("[data-delete-confirm]")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(row(page, "Alpha")).toHaveCount(0);

  await page.reload();
  await expect(row(page, "Alpha (copy)")).toBeVisible();
  await expect(row(page, "Alpha (copy)")).toContainText("2 rules");
  await expect(row(page, "Alpha (copy)")).toContainText("Off");
  await expect(row(page, "Alpha")).toHaveCount(0);
});

test("renames a set and edits and deletes a rule @stateful", async ({
  page,
}) => {
  await createSet(page, "Old name");
  await addRule(page, "First", "major");
  await page.getByLabel("Name", { exact: true }).fill("New name");
  await page.getByRole("button", { name: "Rename" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "New name" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Edit rule First" }).click();
  await page.getByLabel("Title").fill("First, edited");
  await page.getByRole("button", { name: "Save rule" }).click();
  await expect(page.locator('[data-rule="First, edited"]')).toBeVisible();

  await page.getByRole("button", { name: "Delete rule First, edited" }).click();
  await page
    .locator("[data-delete-confirm]")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page.locator('[data-rule="First, edited"]')).toHaveCount(0);
});

test("leaving the rule form with unsaved changes asks first @stateful", async ({
  page,
}) => {
  await createSet(page, "Guarded");
  await page.getByRole("button", { name: "Add rule" }).click();
  await page.getByLabel("Title").fill("Not saved");

  const messages: string[] = [];
  page.once("dialog", async (dialog) => {
    messages.push(dialog.message());
    await dialog.dismiss();
  });
  await page.getByRole("link", { name: "Back to rule sets" }).click();
  await expect.poll(() => messages.length).toBe(1);
  await expect(page).toHaveURL(/\/setup\/rule-sets\/\d+$/);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("link", { name: "Back to rule sets" }).click();
  await expect(page).toHaveURL(/\/setup\/rule-sets$/);
});

// ---- Scope and the effective rules preview (User Story 3) -------------------------------------

async function scopeTo(page: Page, search: string, repo: string) {
  await page.getByLabel("Selected repositories").check();
  await page.getByLabel("Find a repository").fill(search);
  await page.getByRole("button", { name: `Add ${repo}` }).click();
  await page.getByRole("button", { name: "Save scope" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
}

const preview = (page: Page, repo: string) =>
  page.locator(`[data-preview="${repo}"]`);

async function showRules(page: Page, repo: string) {
  await page.goto("/setup/rule-sets");
  await page.getByLabel("Or type owner/name").fill(repo);
  await page.getByRole("button", { name: "Show rules" }).click();
  await expect(preview(page, repo)).toBeVisible();
}

test("scopes a set to selected repositories and previews each repository @stateful", async ({
  page,
}) => {
  await resetStack(); // the seed knows lumen-works/billing-api and harbor-co/atlas
  await createSet(page, "Narrow");
  await addRule(page, "Shared title", "major");
  await scopeTo(page, "billing", "lumen-works/billing-api");
  await expect(
    page.locator('[data-repo="lumen-works/billing-api"]'),
  ).toBeVisible();

  await createSet(page, "Wide");
  await addRule(page, "shared  TITLE", "nit");
  await createSet(page, "Dormant");
  await addRule(page, "Dormant rule", "minor");
  await page.getByRole("switch").first().click();
  await expect(page.getByText("Off", { exact: true }).first()).toBeVisible();

  await showRules(page, "lumen-works/billing-api");
  let region = preview(page, "lumen-works/billing-api");
  await expect(region).toContainText("Narrow");
  await expect(region).toContainText("Wide");
  await expect(region).toContainText("Dormant: switched off");
  await expect(region.getByLabel("Flagged rules")).toContainText(
    "Severity conflict",
  );
  await expect(region).toContainText("Compared by title and file scope only.");

  await showRules(page, "harbor-co/atlas");
  region = preview(page, "harbor-co/atlas");
  await expect(region).toContainText(
    "Narrow: applies only to other repositories",
  );
  await expect(region.getByLabel("Flagged rules")).toHaveCount(0);

  await showRules(page, "nobody/nothing");
  region = preview(page, "nobody/nothing");
  await expect(region).toContainText("Wide");
  await expect(region).toContainText(
    "Narrow: applies only to other repositories",
  );
});

test("selected scope needs a repository, and the same title on different files is not flagged @stateful", async ({
  page,
}) => {
  await resetStack();
  await createSet(page, "Pick");
  await page.getByLabel("Selected repositories").check();
  await page.getByRole("button", { name: "Save scope" }).click();
  await expect(page.getByText("Choose at least one repository.")).toBeVisible();
  await page.getByLabel("Add by name").fill("acme/typed-by-hand");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator('[data-repo="acme/typed-by-hand"]')).toContainText(
    "not currently seen",
  );
  await page.getByRole("button", { name: "Save scope" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await addRule(page, "Same title", "major", { files: "*.ts" });
  await createSet(page, "Other");
  await addRule(page, "Same title", "nit", { files: "*.js" });
  await showRules(page, "acme/typed-by-hand");
  const region = preview(page, "acme/typed-by-hand");
  await expect(region).toContainText("Pick");
  await expect(region.getByLabel("Flagged rules")).toHaveCount(0);
});

// ---- Starter sets (User Story 4) ---------------------------------------------------------------

test("adds a starter set from the empty state, edits it, adds it again @stateful", async ({
  page,
}) => {
  await page.goto("/setup/rule-sets");
  const starter = page.locator('[data-starter="manual-test"]');
  await starter.locator("summary").click();
  await expect(starter).toContainText(
    "Have a checkpoint for every expected result",
  );

  await page
    .getByRole("button", {
      name: "Add the Katalon - Align manual with automation script starter set",
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Katalon - Align manual with automation script",
    }),
  ).toBeVisible();
  await expect(
    page.locator('[data-rule="Have a checkpoint for every expected result"]'),
  ).toBeVisible();

  await page
    .getByRole("button", {
      name: "Edit rule Have a checkpoint for every expected result",
    })
    .click();
  await page.getByLabel("Title").fill("Verify results, edited");
  await page.getByRole("button", { name: "Save rule" }).click();
  await expect(
    page.locator('[data-rule="Verify results, edited"]'),
  ).toBeVisible();

  await page.goto("/setup/rule-sets");
  await page
    .getByRole("button", {
      name: "Add the Katalon - Align manual with automation script starter set",
    })
    .click();
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Katalon - Align manual with automation script (2)",
    }),
  ).toBeVisible();
  await expect(
    page.locator('[data-rule="Have a checkpoint for every expected result"]'),
  ).toBeVisible();
  await expect(
    page.locator('[data-rule="Verify results, edited"]'),
  ).toHaveCount(0);
});

// ---- Export and import (User Story 5) ----------------------------------------------------------

const upload = (page: Page, name: string, text: string) =>
  page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: "text/markdown",
    buffer: Buffer.from(text, "utf8"),
  });

test("exports a set to Markdown and imports it back unchanged @stateful", async ({
  page,
}) => {
  await createSet(page, "Round trip");
  await addRule(page, "Heading in text", "major", {
    files: "*.groovy\nsrc/api/**",
  });
  await page.getByRole("button", { name: "Edit rule Heading in text" }).click();
  await page
    .getByLabel("Why it matters (rationale)")
    .fill("# looks like a title\n## and a rule\nPlain.");
  await page
    .getByLabel("Good example (optional)")
    .fill("```ts\nconst a = 1;\n```");
  await page.getByLabel("Bad example (optional)").fill("var a = 1");
  await page.getByRole("button", { name: "Save rule" }).click();
  await addRule(page, "Second", "nit");

  await page.goto("/setup/rule-sets");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export Round trip" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("round-trip.md");
  const text = await readFile((await download.path())!, "utf8");
  expect(
    text.startsWith('---\nsanctum-rule-set: 1\nname: "Round trip"\n---\n'),
  ).toBe(true);
  expect(text).toContain("\\# looks like a title");

  await page
    .getByRole("button", { name: "Delete rule set Round trip", exact: true })
    .click();
  await page
    .locator("[data-delete-confirm]")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(row(page, "Round trip")).toHaveCount(0);

  await upload(page, "round-trip.md", text);
  const previewCard = page.locator("[data-import-preview]");
  await expect(previewCard).toContainText("Round trip has 2 rules.");
  await previewCard.getByRole("button", { name: "Import" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Round trip" }),
  ).toBeVisible();
  await expect(page.locator('[data-rule="Heading in text"]')).toContainText(
    "Files: *.groovy, src/api/**",
  );
  await expect(page.locator('[data-rule="Heading in text"]')).toContainText(
    "# looks like a title",
  );
  await expect(page.locator('[data-rule="Second"]')).toBeVisible();
  await page.getByRole("button", { name: "Edit rule Heading in text" }).click();
  await expect(page.getByLabel("Good example (optional)")).toHaveValue(
    "```ts\nconst a = 1;\n```",
  );
  await expect(page.getByLabel("Bad example (optional)")).toHaveValue(
    "var a = 1",
  );
});

test("a taken name gets a suggestion, and a file with unknown fields imports with a warning @stateful", async ({
  page,
}) => {
  await createSet(page, "Existing");
  await page.goto("/setup/rule-sets");
  await upload(
    page,
    "x.md",
    '---\nsanctum-rule-set: 1\nname: "Existing"\nteam: "x"\n---\n\n## R\n- severity: nit\n\nBody\n',
  );
  const card = page.locator("[data-import-preview]");
  await expect(card.getByLabel("Name")).toHaveValue("Existing (2)");
  await expect(card.getByLabel("Warnings")).toContainText(
    "Ignored header field: team",
  );
  await card.getByRole("button", { name: "Import" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Existing (2)" }),
  ).toBeVisible();
});

test("a broken file names the line and creates nothing @stateful", async ({
  page,
}) => {
  await page.goto("/setup/rule-sets");
  await upload(
    page,
    "bad.md",
    '---\nsanctum-rule-set: 1\nname: "Bad"\n---\n\n## Broken\n- severity: critical\n',
  );
  const problems = page.locator("[data-import-problems]");
  await expect(problems).toContainText(
    "This file cannot be imported. Nothing was created.",
  );
  await expect(problems).toContainText(
    "Line 6, rule 'Broken': severity Choose blocker, major, minor or nit.",
  );
  await expect(page.locator("[data-import-preview]")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "No rule sets yet" }),
  ).toBeVisible();

  await upload(page, "not-md.md", "just some text");
  await expect(problems).toContainText("Line 1");
});
