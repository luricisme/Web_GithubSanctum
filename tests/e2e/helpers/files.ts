import type { Locator, Page } from "@playwright/test";

// The list of changed files is a rail from 1360px (feature 008) and a "Files (n)" disclosure below it.
// This returns the list, opening the disclosure first when that is how the page shows it.
export async function fileList(page: Page): Promise<Locator> {
  const disclosure = page.locator("[data-files-disclosure]");
  if (await disclosure.isVisible()) {
    const open = await disclosure.evaluate(
      (el) => (el as HTMLDetailsElement).open,
    );
    if (!open) await disclosure.locator("> summary").click();
  }
  return page.getByRole("navigation", { name: "Changed files" });
}

// The thread panel is a column beside the Conversation, and a closed "Threads and comments (n)" strip
// above the files on the Files changed tab and below 1024px (feature 008). This opens the strip when
// that is how the page shows it, and does nothing when the column is already there.
export async function openThreadStrip(page: Page) {
  // The panel is drawn with the frame; look only once the page is interactive.
  await page
    .locator("[data-pr-frame][data-hydrated]")
    .waitFor({ state: "attached" });
  const summary = page.getByText(/^Threads and comments \(\d+\)$/);
  if (!(await summary.isVisible())) return;
  const details = page.locator("details", { has: summary });
  if ((await details.getAttribute("open")) === null) await summary.click();
}

/** Opens the Rule sets field of an AI panel and returns the list, which is drawn over the page (feature 015). */
export async function openRuleSets(panel: Locator): Promise<Locator> {
  await panel.getByTestId("rule-sets-field").click();
  const list = panel.page().getByRole("dialog", { name: "Rule sets" });
  await list.waitFor();
  return list;
}
