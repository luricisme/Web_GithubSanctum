import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConversationView } from "@/components/sections/pr/ConversationView";
import { prDetailSchema } from "@/lib/pr/schema";
import { sampleDetail } from "../support/pr-detail-sample";

const NOW = new Date("2026-12-10T12:00:00Z");

const render = (over: Parameters<typeof sampleDetail>[0] = {}) =>
  renderToStaticMarkup(
    createElement(ConversationView, {
      detail: prDetailSchema.parse({
        ...sampleDetail(over),
        loadedAt: NOW.toISOString(),
      }),
      now: NOW,
    }),
  );

describe("ConversationView", () => {
  it("says so when there is no description", () => {
    expect(render({ body: "" })).toContain("No description");
    expect(render({ body: "  \n" })).toContain("No description");
    expect(render({ body: "Hello" })).not.toContain("No description");
  });

  it("notes a description cut at the limit", () => {
    expect(render({ body: "Hello", bodyTruncated: true })).toContain(
      "Showing the first part. Open on GitHub for the rest.",
    );
  });

  it("words times from the given clock and shows the exact time", () => {
    const html = render();
    expect(html).toContain("1 d ago");
    expect(html).toContain("UTC");
  });

  it("shows an empty conversation as a sentence, not an empty list", () => {
    expect(render({ timeline: [] })).toContain("Nothing here yet.");
  });
});
