import { expect, test } from "@playwright/test";

// The app listens on loopback only and refuses any other Host header (spec FR-032, research R9):
// this is what stops DNS rebinding, where a hostile site's name resolves to 127.0.0.1.

const baseURL = "http://127.0.0.1:3000";

test("answers a loopback Host", async ({ request }) => {
  const response = await request.get(baseURL, {
    headers: { host: "127.0.0.1:3000" },
  });
  expect(response.status()).toBe(200);
});

for (const host of ["evil.test", "127.0.0.1.evil.test", "evil.test:3000"]) {
  test(`refuses the Host ${host} with 421`, async ({ request }) => {
    const response = await request.get(baseURL, { headers: { host } });
    expect(response.status()).toBe(421);
  });
}

test("refuses the status route for another Host too", async ({ request }) => {
  const response = await request.get(`${baseURL}/api/fetch/status`, {
    headers: { host: "evil.test" },
  });
  expect(response.status()).toBe(421);
});

test("refuses the PR page for another Host too", async ({ request }) => {
  const path = `${baseURL}/pr/lumen-works/billing-api/482`;
  expect(
    (await request.get(path, { headers: { host: "127.0.0.1:3000" } })).status(),
  ).toBe(200);
  const response = await request.get(path, { headers: { host: "evil.test" } });
  expect(response.status()).toBe(421);
});
