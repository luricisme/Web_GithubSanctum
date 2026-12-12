import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";
export type { Page } from "@playwright/test";

// The inbox streams in after the static shell, so a test that types straight after goto could hit
// a screen that is not hydrated yet. This `test` waits for the final, hydrated inbox first.
export const test = base.extend({
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      if (options?.waitUntil === "domcontentloaded") return response;
      // A PR page has no inbox to wait for; its header is in the first HTML and the body streams in
      // behind a skeleton, so wait for the skeleton to go.
      if (url.startsWith("/pr/")) {
        await page
          .locator('[aria-busy="true"]')
          .first()
          .waitFor({ state: "detached" });
        return response;
      }
      const loading = url.includes("state=loading");
      await page
        .locator(
          `[data-hydrated="true"]${loading ? "" : ':not([data-inbox-state="loading"])'}`,
        )
        .waitFor({ state: "attached" });
      // Connection checks stream in after the shell; wait until every row has its result.
      await page
        .locator("[data-connection-pending]")
        .first()
        .waitFor({ state: "detached" });
      return response;
    };
    await provide(page);
  },
});
