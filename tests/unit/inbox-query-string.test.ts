import { describe, expect, it } from "vitest";
import { defaultQuery, type InboxQuery } from "@/lib/inbox/query";
import {
  inboxHref,
  parseInboxQuery,
  parseInboxQueryString,
  serializeInboxQuery,
} from "@/lib/inbox/query-string";

const full: InboxQuery = {
  tab: "review",
  repository: "lumen-works/web-app",
  search: "focus & #479",
  sortDirection: "oldest",
  hideDrafts: true,
};

describe("serializeInboxQuery", () => {
  it("leaves out every value that equals its default", () => {
    expect(serializeInboxQuery(defaultQuery)).toBe("");
    expect(serializeInboxQuery({ ...defaultQuery, tab: "review" })).toBe(
      "tab=review",
    );
    expect(serializeInboxQuery({ ...defaultQuery, hideDrafts: true })).toBe(
      "drafts=hide",
    );
    expect(
      serializeInboxQuery({ ...defaultQuery, sortDirection: "oldest" }),
    ).toBe("sort=oldest");
  });

  it("writes the five keys in a fixed order", () => {
    expect(
      Array.from(new URLSearchParams(serializeInboxQuery(full)).keys()),
    ).toEqual(["tab", "repo", "q", "sort", "drafts"]);
  });
});

describe("parseInboxQuery", () => {
  it("returns the defaults for an empty address", () => {
    expect(parseInboxQuery({})).toEqual(defaultQuery);
  });

  it("reads the five keys", () => {
    expect(
      parseInboxQuery({
        tab: "review",
        repo: "lumen-works/web-app",
        q: "focus",
        sort: "oldest",
        drafts: "hide",
      }),
    ).toEqual({ ...full, search: "focus" });
  });

  it("ignores unknown keys and bad values, one by one", () => {
    expect(
      parseInboxQuery({
        tab: "everything",
        repo: "not-a-repository",
        q: "x".repeat(101),
        sort: "random",
        drafts: "yes",
        state: "failed",
      }),
    ).toEqual(defaultQuery);
    expect(parseInboxQuery({ tab: "review", sort: "nope" })).toEqual({
      ...defaultQuery,
      tab: "review",
    });
  });

  it("takes the first value of a repeated key and accepts a 100-character search", () => {
    expect(parseInboxQuery({ tab: ["review", "mine"] }).tab).toBe("review");
    expect(parseInboxQuery({ q: "x".repeat(100) }).search).toHaveLength(100);
  });

  it("is stable through a round trip", () => {
    const text = serializeInboxQuery(full);
    expect(parseInboxQueryString(text)).toEqual(full);
    expect(serializeInboxQuery(parseInboxQueryString(text))).toBe(text);
  });
});

describe("inboxHref", () => {
  it("is the plain inbox when there is nothing to restore", () => {
    expect(inboxHref(undefined)).toBe("/");
    expect(inboxHref("")).toBe("/");
  });

  it("rebuilds the same query", () => {
    expect(inboxHref(serializeInboxQuery(full))).toBe(
      `/?${serializeInboxQuery(full)}`,
    );
  });

  it("keeps the allowed keys only, whatever else the value carries", () => {
    expect(inboxHref("tab=review&evil=1&state=failed")).toBe("/?tab=review");
    expect(inboxHref("tab=review&back=%2F%3Ftab%3Dmine")).toBe("/?tab=review");
    expect(inboxHref("https://evil.example/?tab=review")).toBe("/");
    expect(inboxHref("javascript:alert(1)")).toBe("/");
    expect(inboxHref("//evil.example")).toBe("/");
    expect(inboxHref("q=javascript:alert(1)")).toBe(
      "/?q=javascript%3Aalert%281%29",
    );
  });

  it("never produces a scheme, host or fragment", () => {
    for (const value of ["#x", "tab=review#x", "/\\evil", "\n"]) {
      expect(inboxHref(value)).toMatch(/^\/(\?[A-Za-z0-9%+.*_=&-]*)?$/);
    }
  });
});
