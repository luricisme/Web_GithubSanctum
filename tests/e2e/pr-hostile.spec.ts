import { expect, test } from "@playwright/test";
import { fixtureAction, resetStack } from "./helpers/stack";

// F3 (lumen-works/web-app#479): hostile text must show as text or safe formatting, never run.

const F3 = "/pr/lumen-works/web-app/479";

test("no script runs and the DOM has no injected elements", async ({
  page,
}) => {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, "__pwned", {
      configurable: true,
      get: () => undefined,
      set: () => {
        (window as unknown as { __tripped: boolean }).__tripped = true;
      },
    });
  });
  await page.goto(F3);
  await expect(page.getByRole("region", { name: "Description" })).toBeVisible();

  expect(
    await page.evaluate(
      () => (window as unknown as { __tripped?: boolean }).__tripped,
    ),
  ).toBeUndefined();
  expect(dialogs).toEqual([]);
  const main = page.locator("main");
  await expect(
    main.locator("script, style, iframe, object, embed"),
  ).toHaveCount(0);
  await expect(main.locator("img")).toHaveCount(0);
  await expect(main.locator("[onerror], [onclick], [onload]")).toHaveCount(0);
  await expect(
    main.locator('a[href^="javascript:" i], a[href^="data:" i]'),
  ).toHaveCount(0);
});

test("the image is a link and every link is safe", async ({ page }) => {
  await page.goto(F3);
  const image = page.getByRole("link", { name: "Image: tracker" }).first();
  await expect(image).toHaveAttribute(
    "href",
    "https://tracker.example/pixel.png",
  );
  const links = page.locator("main a");
  const count = await links.count();
  for (let index = 0; index < count; index++) {
    const link = links.nth(index);
    const href = (await link.getAttribute("href")) ?? "";
    expect(href).toMatch(/^(https?:|mailto:|\/|#)/);
    if (href.startsWith("http") && !href.startsWith("http://127.0.0.1")) {
      await expect(link).toHaveAttribute("rel", /noopener/);
      await expect(link).toHaveAttribute("target", "_blank");
    }
  }
});

test("markup is shown as text and invisible characters in a login are visible escapes", async ({
  page,
}) => {
  await page.goto(F3);
  const timeline = page.getByRole("list", { name: "Timeline" });
  await expect(timeline).toContainText(
    "<script>window.__pwned = 1</script> fix focus",
  );
  await expect(timeline).toContainText("ev\\u{200B}il");
  await expect(timeline).toContainText("admin\\u{202E}");
  await expect(timeline).toContainText("review text");
  await expect(timeline.getByText("Control characters:").first()).toBeVisible();
  // The control characters themselves are gone.
  const text = await timeline.innerText();
  expect(text).not.toMatch(/[\u0007\u001B]/);
});

test("a very long description cuts with a note and the page does not scroll sideways", async ({
  page,
}) => {
  await page.goto(F3);
  await expect(
    page
      .getByText("Showing the first part. Open on GitHub for the rest.")
      .first(),
  ).toBeVisible();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

// Feature 007 (spec FR-040, SC-009): the text of a draft comment, its explanation, its rule title and its
// suggestion come from an AI or a person and are shown as plain text, never as markup.
test.describe("@stateful hostile draft comments", () => {
  test.beforeEach(async () => {
    await resetStack();
  });
  test.afterEach(async () => {
    await resetStack();
  });

  test("markup, links and images in a draft comment are text, and nothing runs", async ({
    page,
  }) => {
    const dialogs: string[] = [];
    page.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.addInitScript(() => {
      Object.defineProperty(window, "__pwned", {
        configurable: true,
        get: () => undefined,
        set: () => {
          (window as unknown as { __tripped: boolean }).__tripped = true;
        },
      });
    });
    await fixtureAction({ name: "seedHostileDraft" });
    await page.goto(`${F3}?tab=files`);
    const box = page.locator('main article[data-source="ai"]').first();
    await expect(box).toBeVisible();
    // the hostile sentences are there as text
    await expect(box).toContainText("<img src=x onerror");
    await expect(box).toContainText("<script>window.__pwned=1</script>");
    await expect(box).toContainText("[click](javascript:alert(1))");
    await expect(box).toContainText("<b>rule</b>");
    // and made no element, link, image or handler
    await expect(
      box.locator("img, script, style, iframe, a, b, i"),
    ).toHaveCount(0);
    const main = page.locator("main");
    await expect(main.locator("script, iframe, object, embed")).toHaveCount(0);
    await expect(main.locator("img")).toHaveCount(0);
    await expect(main.locator("[onerror], [onclick], [onload]")).toHaveCount(0);
    await expect(
      main.locator('a[href^="javascript:" i], a[href^="data:" i]'),
    ).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { __tripped?: boolean }).__tripped,
      ),
    ).toBeUndefined();
    expect(dialogs).toEqual([]);
  });
});
