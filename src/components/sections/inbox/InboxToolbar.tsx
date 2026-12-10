"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { InboxQuery } from "@/lib/inbox/query";

type Props = {
  query: InboxQuery;
  repositories: string[];
  onChange: (patch: Partial<InboxQuery>) => void;
};

const labelClass = "text-xs font-medium text-muted";

// Search, repository filter, sort and hide drafts, each with a visible label.
export function InboxToolbar({ query, repositories, onChange }: Props) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-search`} className={labelClass}>
          Search
        </label>
        <Input
          id={`${id}-search`}
          type="search"
          placeholder="Title or #"
          value={query.search}
          onChange={(event) => onChange({ search: event.target.value })}
          className="w-36"
        />
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-repository`} className={labelClass}>
          Repository
        </label>
        <Select
          id={`${id}-repository`}
          value={query.repository}
          onChange={(event) => onChange({ repository: event.target.value })}
          className="w-44 max-w-full"
        >
          <option value="all">All repositories</option>
          {repositories.map((repository) => (
            <option key={repository} value={repository}>
              {repository}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-sort`} className={labelClass}>
          Sort
        </label>
        <Select
          id={`${id}-sort`}
          value={query.sortDirection}
          onChange={(event) =>
            onChange({
              sortDirection: event.target.value as InboxQuery["sortDirection"],
            })
          }
          className="w-40"
        >
          <option value="newest">Newest updated</option>
          <option value="oldest">Oldest updated</option>
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <Switch
          id={`${id}-drafts`}
          checked={query.hideDrafts}
          onChange={(event) => onChange({ hideDrafts: event.target.checked })}
        />
        <label htmlFor={`${id}-drafts`} className="text-sm text-ink">
          Hide drafts
        </label>
      </div>
    </div>
  );
}
