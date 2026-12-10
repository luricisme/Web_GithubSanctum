import { expect, test, type Page } from "@playwright/test";

const SCRIPT = /\/_next\/static\/.*\.js(\?|$)/;
const figure = (page: Page) => page.locator("[data-hairline-figure]");

async function scriptsOn(page: Page, path: string) {
  const loaded = new Set<string>();
  page.on("request", (request) => {
    if (SCRIPT.test(request.url())) loaded.add(new URL(request.url()).pathname);
  });
  await page.goto(path, { waitUntil: "networkidle" });
  return loaded;
}

test("under reduced motion the figure has no running animation (FR-019)", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?state=empty-none");
  await expect(figure(page)).toHaveAttribute("data-state", "ready");
  const running = await page.evaluate(() => document.getAnimations().length);
  expect(running).toBe(0);
});

test("the figure's code loads only on the empty states", async ({
  browser,
}) => {
  const home = await scriptsOn(
    await (await browser.newContext()).newPage(),
    "/",
  );
  const empty = await scriptsOn(
    await (await browser.newContext()).newPage(),
    "/?state=empty-none",
  );
  const extra = [...empty].filter((script) => !home.has(script));
  expect(extra.length).toBeGreaterThan(0);
});

test("the empty text is there before and after the figure loads", async ({
  page,
}) => {
  await page.goto("/?state=empty-none", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("No open pull requests")).toBeVisible();
  await expect(figure(page)).toHaveAttribute("data-state", "ready");
  await expect(page.getByText("No open pull requests")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh", exact: true }).last(),
  ).toBeVisible();
});

test("if the figure cannot load, the empty text and actions stay complete", async ({
  browser,
}) => {
  const home = await scriptsOn(
    await (await browser.newContext()).newPage(),
    "/",
  );
  const context = await browser.newContext();
  // Block every script that the default inbox does not need, which includes the figure's.
  await context.route(SCRIPT, (route) => {
    const path = new URL(route.request().url()).pathname;
    return home.has(path) ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  await page.goto("/?state=empty-none");
  await expect(page.getByText("No open pull requests")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh", exact: true }).last(),
  ).toBeVisible();
  await expect(figure(page)).toHaveAttribute("data-state", "failed");
  await context.close();
});
