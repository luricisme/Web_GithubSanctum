import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrHeader, type PrHeaderData } from "@/components/sections/pr/PrHeader";

const BASE: PrHeaderData = {
  title: "Add proration for mid-cycle plan changes",
  owner: "lumen-works",
  repo: "billing-api",
  number: 482,
  head: "feature/mine-01",
  base: "main",
  isDraft: false,
  ci: "failing",
  review: "changes_requested",
  url: "https://github.com/lumen-works/billing-api/pull/482",
};

const render = (data: Partial<PrHeaderData> = {}, back?: string) =>
  renderToStaticMarkup(
    createElement(PrHeader, { data: { ...BASE, ...data }, back }),
  );

describe("PrHeader", () => {
  it("shows title, number, repository, branches, status and the GitHub link", () => {
    const html = render();
    expect(html).toContain("Add proration for mid-cycle plan changes");
    expect(html).toContain("#482");
    expect(html).toContain("lumen-works/billing-api");
    expect(html).toContain("feature/mine-01 into main");
    expect(html).toContain("Failing");
    expect(html).toContain("Changes requested");
    expect(html).toMatch(
      /<a href="https:\/\/github\.com\/lumen-works\/billing-api\/pull\/482"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
    );
  });

  it("shows the Draft label exactly when the PR is a draft", () => {
    expect(render({ isDraft: true })).toContain("Draft");
    expect(render({ isDraft: false })).not.toContain("Draft");
  });

  it("reads the same whether or not the head branch is in a fork", () => {
    const fork = { ...BASE, isFork: true } as PrHeaderData;
    expect(renderToStaticMarkup(createElement(PrHeader, { data: fork }))).toBe(
      render(),
    );
    expect(render()).not.toMatch(/fork/i);
  });

  it("keeps the full text of a 300-character title, branch and path", () => {
    const title = `T${"itle ".repeat(60)}`.slice(0, 300);
    const head = `feature/${"b".repeat(292)}`;
    const repo = "r".repeat(100);
    const html = render({ title, head, repo });
    expect(title).toHaveLength(300);
    expect(html).toContain(title);
    expect(html).toContain(head);
    expect(html).toContain(`lumen-works/${repo}`);
  });

  it("shows markup in the title as text and creates no element", () => {
    const html = render({ title: '<img src=x onerror="alert(1)">' });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=");
  });

  it("links back to the inbox with the query it came from", () => {
    expect(render({}, "tab=review&drafts=hide")).toContain(
      'href="/?tab=review&amp;drafts=hide"',
    );
    expect(render({})).toContain('href="/"');
  });

  it("drops a hostile back value down to the allowed keys", () => {
    const html = render({}, "tab=review&evil=1&x=%3Cscript%3E");
    expect(html).toContain('href="/?tab=review"');
    expect(html).not.toContain("evil");
    expect(render({}, "https://evil.example/")).toContain('href="/"');
    expect(render({}, "javascript:alert(1)")).not.toMatch(/javascript:/);
  });

  it("shows no link to GitHub when the address is not a github.com one", () => {
    expect(render({ url: "https://evil.example/pull/1" })).not.toContain(
      "Open on GitHub",
    );
    expect(render({ url: null })).not.toContain("Open on GitHub");
  });
});
