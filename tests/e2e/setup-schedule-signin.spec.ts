import { expect, test } from "./helpers/hydrated";
import {
  clearFixtureDesktop,
  resetStack,
  setFixtureDesktop,
} from "./helpers/stack";

// The start-at-sign-in switches (specs/003-github-connection-inbox, User Story 4). The fixture
// stack runs with the background service off, so these switches must be disabled and say why; no
// test ever writes to the real Windows registry.

test.beforeEach(async () => {
  await resetStack();
});

test("both sign-in switches are disabled and say why on this stack @stateful", async ({
  page,
}) => {
  await page.goto("/setup/schedule");
  const autostart = page.getByRole("switch", {
    name: "Start when I sign in to Windows",
  });
  const browser = page.getByRole("switch", {
    name: "Open the inbox in the browser at sign-in",
  });
  await expect(autostart).toBeDisabled();
  await expect(browser).toBeDisabled();
  await expect(autostart).toHaveAccessibleDescription(
    /Runs the app in the background when you sign in\. No window opens\..*Disabled in this environment\.$/,
  );
  await expect(browser).toHaveAccessibleDescription(
    /Also opens the inbox in your default browser when you sign in\./,
  );
});

test("in the desktop app the second switch is about its window @stateful", async ({
  page,
}) => {
  setFixtureDesktop();
  try {
    await page.goto("/setup/schedule");
    await expect(
      page.getByRole("switch", { name: "Open the window at sign-in" }),
    ).toHaveAccessibleDescription(
      /^Also opens the app's window when you sign in\./,
    );
    await expect(page.getByText("browser")).toHaveCount(0);
  } finally {
    clearFixtureDesktop();
  }
});

test("the stored defaults show: start at sign-in on, browser off @stateful", async ({
  page,
}) => {
  await page.goto("/setup/schedule");
  await expect(
    page.getByRole("switch", { name: "Start when I sign in to Windows" }),
  ).toBeChecked();
  await expect(
    page.getByRole("switch", {
      name: "Open the inbox in the browser at sign-in",
    }),
  ).not.toBeChecked();
});
