import { z } from "zod";
import { defaultQuery, type InboxQuery } from "./query";

// The inbox query as it lives in the address (contracts/pr-detail-data-and-states.md, "Inbox
// changes"). Five keys only; every other key and every bad value is ignored, so a `back` value
// that comes from the browser can never carry anything else into a link.

export const MAX_SEARCH_LENGTH = 100;

type Source = Record<string, string | string[] | undefined>;

const tabSchema = z.enum(["mine", "review"]);
const repositorySchema = z
  .string()
  .regex(/^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/);
const searchSchema = z.string().max(MAX_SEARCH_LENGTH);

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** Reads the five keys from an address; anything missing or invalid keeps its default. */
export function parseInboxQuery(source: Source): InboxQuery {
  const tab = tabSchema.safeParse(first(source.tab));
  const repository = repositorySchema.safeParse(first(source.repo));
  const search = searchSchema.safeParse(first(source.q));
  return {
    tab: tab.success ? tab.data : defaultQuery.tab,
    repository: repository.success ? repository.data : defaultQuery.repository,
    search: search.success ? search.data : defaultQuery.search,
    sortDirection:
      first(source.sort) === "oldest" ? "oldest" : defaultQuery.sortDirection,
    hideDrafts: first(source.drafts) === "hide",
  };
}

/** Parses a query string such as the `back` value of a PR address. */
export function parseInboxQueryString(text: string | undefined): InboxQuery {
  const params = new URLSearchParams(text ?? "");
  return parseInboxQuery({
    tab: params.get("tab") ?? undefined,
    repo: params.get("repo") ?? undefined,
    q: params.get("q") ?? undefined,
    sort: params.get("sort") ?? undefined,
    drafts: params.get("drafts") ?? undefined,
  });
}

/** The query string (no leading `?`) for a query; values equal to the default are left out. */
export function serializeInboxQuery(query: InboxQuery): string {
  const params = new URLSearchParams();
  if (query.tab !== defaultQuery.tab) params.set("tab", query.tab);
  if (query.repository !== defaultQuery.repository) {
    params.set("repo", query.repository);
  }
  if (query.search !== defaultQuery.search) params.set("q", query.search);
  if (query.sortDirection !== defaultQuery.sortDirection) {
    params.set("sort", "oldest");
  }
  if (query.hideDrafts) params.set("drafts", "hide");
  return params.toString();
}

/** The inbox address to go back to: `/` plus the re-parsed, re-serialised `back` value. */
export function inboxHref(back: string | string[] | undefined): string {
  const text = serializeInboxQuery(parseInboxQueryString(first(back)));
  return text ? `/?${text}` : "/";
}
