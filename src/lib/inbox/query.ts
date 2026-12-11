export type Tab = "mine" | "review";

// The fields filtering, search and sorting read; both the sample set and the real rows have them.
export type QueryRow = {
  tab: Tab;
  title: string;
  number: number;
  repository: { owner: string; name: string };
  isDraft: boolean;
  updatedOffsetMinutes: number;
};

export type InboxQuery = {
  tab: Tab;
  // "all" or "owner/name"
  repository: string;
  search: string;
  sortDirection: "newest" | "oldest";
  hideDrafts: boolean;
};

export const defaultQuery: InboxQuery = {
  tab: "mine",
  repository: "all",
  search: "",
  sortDirection: "newest",
  hideDrafts: false,
};

// Filters (not the tab or the sort order) that differ from the default.
const hasActiveFilter = (q: InboxQuery) =>
  q.repository !== defaultQuery.repository ||
  q.search.trim() !== "" ||
  q.hideDrafts;

function matchesSearch(pr: QueryRow, search: string): boolean {
  const term = search.trim().toLowerCase();
  if (term === "") return true;
  if (pr.title.toLowerCase().includes(term)) return true;
  const digits = term.replace(/^#/, "");
  return /^\d+$/.test(digits) && String(pr.number) === digits;
}

export function applyQuery<T extends QueryRow>(
  prs: readonly T[],
  query: InboxQuery,
): { rows: T[]; isNoMatch: boolean } {
  const direction = query.sortDirection === "newest" ? 1 : -1;
  const rows = prs
    .filter(
      (pr) =>
        pr.tab === query.tab &&
        (query.repository === "all" ||
          `${pr.repository.owner}/${pr.repository.name}` ===
            query.repository) &&
        matchesSearch(pr, query.search) &&
        !(query.hideDrafts && pr.isDraft),
    )
    // Array.prototype.sort is stable, so equal times keep their sample order.
    .sort(
      (a, b) => direction * (a.updatedOffsetMinutes - b.updatedOffsetMinutes),
    );
  return { rows, isNoMatch: rows.length === 0 && hasActiveFilter(query) };
}
