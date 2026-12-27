"use client";

import { useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  removeRule,
  setLinkedIssues,
  setOwnerShown,
  setRepoShown,
} from "@/app/setup/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { repoLock } from "@/lib/issues/status";
import type { PickerOwner } from "@/lib/settings/repositories";
import type { ScopeRule } from "@/lib/settings/scope";
import { AddByName } from "./AddByName";
import { QuickCheckField } from "./QuickCheckField";
import { StatusNote } from "./StatusNote";

type Props = {
  groups: PickerOwner[];
  rules: ScopeRule[];
  mode: "all_except_hidden" | "only_selected";
  listedAt: string | null;
  /** Feature 011: Jira values present, and the repositories (`owner/name`, lower case) that are on. */
  linkedIssues: { ready: boolean; on: string[] };
  /** Feature 009: the quick check command per repository (`owner/name`, lower case). */
  quickChecks: Record<string, string>;
};

const matches = (text: string, term: string) =>
  text.toLowerCase().includes(term);

// Every repository the token can access, grouped by owner, with one "Shown in inbox" switch per
// owner and per repository (contracts/setup-page.md). Owners start collapsed and render their
// rows only when open, so a list of hundreds of repositories stays light.
export function RepoPicker({
  groups,
  rules,
  mode,
  listedAt,
  linkedIssues,
  quickChecks,
}: Props) {
  const id = useId();
  const linkedOn = useMemo(() => new Set(linkedIssues.on), [linkedIssues.on]);
  const lock = repoLock(linkedIssues.ready);
  const lockId = `${id}-jira-lock`;
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const term = search.trim().toLowerCase();

  const visible = useMemo(
    () =>
      groups
        .map((group) => {
          if (term === "")
            return { group, repos: group.repos, forceOpen: false };
          const ownerMatch = matches(group.owner, term);
          const repos = ownerMatch
            ? group.repos
            : group.repos.filter((repo) =>
                matches(`${group.owner}/${repo.name}`, term),
              );
          return { group, repos, forceOpen: !ownerMatch && repos.length > 0 };
        })
        .filter(
          ({ repos, group }) => repos.length > 0 || matches(group.owner, term),
        ),
    [groups, term],
  );

  function run(action: () => Promise<{ ok: boolean; message?: string }>) {
    startTransition(async () => {
      const result = await action();
      setMessage(
        result.ok
          ? null
          : { ok: false, text: result.message ?? "That could not be saved." },
      );
    });
  }

  const shownWord = mode === "only_selected" ? "selected" : "hidden";
  const typed = rules.filter(
    (rule) =>
      rule.kind === (mode === "only_selected" ? "selected" : "hidden") &&
      !groups.some(
        (group) =>
          group.owner.toLowerCase() === rule.owner &&
          (rule.name === "" ||
            group.repos.some((repo) => repo.name.toLowerCase() === rule.name)),
      ),
  );

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-3">
        <Label htmlFor={`${id}-search`}>Search repositories</Label>
        <Input
          id={`${id}-search`}
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Owner or repository"
          className="w-64 max-w-full"
        />
        <p className="text-xs text-muted">
          {listedAt
            ? `Listed by the fetch of ${new Date(listedAt).toISOString().slice(0, 16).replace("T", " ")} UTC.`
            : null}
        </p>
      </div>

      {groups.length === 0 ? (
        <StatusNote>
          Run a fetch to list your repositories. Open the inbox and press
          Refresh.
        </StatusNote>
      ) : visible.length === 0 ? (
        <StatusNote>No repository matches that search.</StatusNote>
      ) : (
        <ul className="m-0 list-none bw-t-hair border-rule p-0">
          {visible.map(({ group, repos, forceOpen }) => {
            const isOpen = forceOpen || open.has(group.owner);
            return (
              <li key={group.owner} className="bw-b-hair py-2">
                <div className="flex flex-wrap items-center gap-3">
                  <Switch
                    id={`${id}-owner-${group.owner}`}
                    aria-label={`${group.owner}, all repositories shown in inbox`}
                    checked={group.state === "all"}
                    disabled={pending}
                    onChange={(event) =>
                      run(() =>
                        setOwnerShown({
                          owner: group.owner,
                          shown: event.target.checked,
                        }),
                      )
                    }
                  />
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`${id}-rows-${group.owner}`}
                    onClick={() =>
                      setOpen((current) => {
                        const next = new Set(current);
                        if (next.has(group.owner)) next.delete(group.owner);
                        else next.add(group.owner);
                        return next;
                      })
                    }
                    className="inline-flex min-h-8 items-center text-left text-sm font-bold text-ink underline-offset-4 hover:underline"
                  >
                    {group.owner}
                  </button>
                  <span className="text-xs text-muted">
                    {group.repos.length}{" "}
                    {group.repos.length === 1 ? "repository" : "repositories"}
                    {group.openPrs > 0
                      ? `, ${group.openPrs} open PR${group.openPrs === 1 ? "" : "s"}`
                      : ""}
                    {group.state === "some" ? ", some shown" : ""}
                    {group.state === "none" ? ", none shown" : ""}
                  </span>
                </div>
                {isOpen ? (
                  <ul
                    id={`${id}-rows-${group.owner}`}
                    className="m-0 mt-2 grid list-none gap-4 pl-8 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-3 sm:gap-y-1"
                  >
                    {lock ? (
                      <li
                        id={`${lockId}-${group.owner}`}
                        className="text-xs text-muted sm:col-span-full"
                      >
                        {lock}{" "}
                        <Link
                          href="/setup/connections"
                          className="text-ink underline underline-offset-4"
                        >
                          Open Connections
                        </Link>
                      </li>
                    ) : null}
                    {repos.map((repo) => (
                      <li
                        key={repo.name}
                        className="flex flex-wrap items-center gap-3 sm:col-span-full sm:grid sm:grid-cols-subgrid"
                      >
                        <Switch
                          aria-label={`${group.owner}/${repo.name} shown in inbox`}
                          checked={repo.shown}
                          disabled={pending}
                          onChange={(event) =>
                            run(() =>
                              setRepoShown({
                                owner: group.owner,
                                name: repo.name,
                                shown: event.target.checked,
                              }),
                            )
                          }
                        />
                        <span className="flex min-w-0 flex-wrap items-center gap-3">
                          <span className="min-w-0 text-sm break-all">
                            {repo.name}
                          </span>
                          {repo.isPrivate ? (
                            <Badge variant="outline">Private</Badge>
                          ) : null}
                          {repo.isArchived ? (
                            <Badge variant="outline">Archived</Badge>
                          ) : null}
                        </span>
                        <span className="text-xs text-muted sm:text-right">
                          {repo.openPrs} open PR{repo.openPrs === 1 ? "" : "s"}
                        </span>
                        <span className="flex basis-full items-center gap-2 sm:basis-auto sm:justify-self-start">
                          <Checkbox
                            id={`${id}-jira-${group.owner}-${repo.name}`}
                            checked={linkedOn.has(
                              `${group.owner}/${repo.name}`.toLowerCase(),
                            )}
                            disabled={pending || !linkedIssues.ready}
                            aria-describedby={
                              lock ? `${lockId}-${group.owner}` : undefined
                            }
                            onCheckedChange={(checked) =>
                              run(() =>
                                setLinkedIssues({
                                  owner: group.owner,
                                  name: repo.name,
                                  on: checked === true,
                                }),
                              )
                            }
                          />
                          <Label
                            htmlFor={`${id}-jira-${group.owner}-${repo.name}`}
                            className="text-xs text-ink-2"
                          >
                            Fetch linked Jira issues
                          </Label>
                        </span>
                        <QuickCheckField
                          owner={group.owner}
                          name={repo.name}
                          saved={
                            quickChecks[
                              `${group.owner}/${repo.name}`.toLowerCase()
                            ] ?? null
                          }
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <AddByName mode={mode} onResult={setMessage} />

      {typed.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-bold">Added by name</h3>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {typed.map((rule) => {
              const label = rule.name
                ? `${rule.owner}/${rule.name}`
                : rule.owner;
              return (
                <li key={label} className="flex items-center gap-2 text-sm">
                  <span>
                    {label} ({shownWord})
                  </span>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={pending}
                    aria-label={`Remove ${label}`}
                    onClick={() =>
                      run(() =>
                        removeRule({
                          kind: rule.kind,
                          owner: rule.owner,
                          name: rule.name,
                        }),
                      )
                    }
                  >
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {message ? (
        <StatusNote kind={message.ok ? "success" : "error"}>
          {message.text}
        </StatusNote>
      ) : null}
    </div>
  );
}
