import { expect, test } from "@playwright/test";

// REVIEW.md finding 8: no page may be put in a frame.
test("every response forbids framing", async ({ request }) => {
  for (const path of ["/", "/setup/connections", "/api/fetch/status"]) {
    const response = await request.get(path);
    expect(response.headers()["content-security-policy"], path).toContain(
      "frame-ancestors 'none'",
    );
  }
});
