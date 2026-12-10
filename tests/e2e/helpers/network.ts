import type { Page } from "@playwright/test";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

// Records every request whose host is not the local machine, so a test can assert that nothing
// left it (spec FR-016). data: and blob: URLs have no host and are not network requests.
export function trackExternalRequests(page: Page): string[] {
  const external: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (!LOCAL_HOSTS.has(url.hostname)) external.push(request.url());
  });
  return external;
}
