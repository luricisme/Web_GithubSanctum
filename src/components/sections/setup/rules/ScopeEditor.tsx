"use client";

import { useId, useState, useTransition } from "react";
import { setRuleSetScope } from "@/app/setup/rule-sets/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_REPOS } from "@/lib/rules/limits";
import { repoFullNameSchema } from "@/lib/rules/schema";
import { StatusNote } from "../StatusNote";

const SUGGESTIONS = 12;

// Where one rule set applies: all repositories, or selected ones. The choice and the list stay in
// this form until Save, so switching to "all" by mistake does not lose the list within the same edit.
export function ScopeEditor({
  setId,
  version,
  scope: savedScope,
  repos: savedRepos,
  known,
}: {
  setId: number;
  version: number;
  scope: "all" | "selected";
  repos: string[];
  /** Repositories the app knows, `owner/name`. */
  known: string[];
}) {
  const id = useId();
  const [scope, setScope] = useState(savedScope);
  const [repos, setRepos] = useState(savedRepos);
  const [find, setFind] = useState("");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const seen = new Set(known);
  const term = find.trim().toLowerCase();
  const matches = known
    .filter((name) => !repos.includes(name) && name.includes(term))
    .slice(0, SUGGESTIONS);
  const changed =
    scope !== savedScope ||
    (scope === "selected" &&
      JSON.stringify([...repos].sort()) !==
        JSON.stringify([...savedRepos].sort()));

  function add(name: string) {
    setRepos((current) =>
      current.includes(name) ? current : [...current, name],
    );
  }

  function addTyped() {
    const parsed = repoFullNameSchema.safeParse(typed);
    if (!parsed.success) {
      setNote({ ok: false, text: parsed.error.issues[0].message });
      return;
    }
    add(parsed.data);
    setTyped("");
    setNote(null);
  }

  function save() {
    startTransition(async () => {
      const result = await setRuleSetScope({
        id: setId,
        version,
        scope,
        repos: scope === "selected" ? repos : [],
      });
      setNote(
        result.ok
          ? { ok: true, text: "Saved." }
          : { ok: false, text: result.message },
      );
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <h2 id={`${id}-title`} className="m-0 text-lg font-bold">
        Where it applies
      </h2>
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="sr-only">
          Repositories this rule set applies to
        </legend>
        {(
          [
            ["all", "All repositories"],
            ["selected", "Selected repositories"],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-3 text-sm"
          >
            <input
              type="radio"
              name={`${id}-scope`}
              value={value}
              checked={scope === value}
              onChange={() => setScope(value)}
              className="size-4"
            />
            {label}
          </label>
        ))}
      </fieldset>

      {scope === "selected" ? (
        <div className="flex flex-col gap-3">
          {repos.length === 0 ? (
            <p className="m-0 text-sm text-ink-2">
              No repository chosen yet. Choose at least one.
            </p>
          ) : (
            <ul
              className="m-0 flex list-none flex-col gap-1 p-0"
              aria-label="Selected repositories"
            >
              {repos.map((name) => (
                <li
                  key={name}
                  data-repo={name}
                  className="flex flex-wrap items-center gap-2 text-sm"
                >
                  <span className="font-mono">{name}</span>
                  {seen.has(name) ? null : (
                    <span className="rounded-control bg-ci-pending-bg px-1 text-ci-pending">
                      not currently seen
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    aria-label={`Remove ${name}`}
                    onClick={() =>
                      setRepos((cur) => cur.filter((r) => r !== name))
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-find`}>Find a repository</Label>
            <Input
              id={`${id}-find`}
              value={find}
              onChange={(event) => setFind(event.target.value)}
              placeholder="Part of owner/name"
              className="w-72 max-w-full"
              autoComplete="off"
            />
            {matches.length > 0 ? (
              <ul
                className="m-0 flex list-none flex-wrap gap-2 p-0"
                aria-label="Matching repositories"
              >
                {matches.map((name) => (
                  <li key={name}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={`Add ${name}`}
                      onClick={() => add(name)}
                    >
                      {name}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              addTyped();
            }}
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-typed`}>Add by name</Label>
              <Input
                id={`${id}-typed`}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder="owner/name"
                className="w-72 max-w-full"
                autoComplete="off"
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              disabled={typed.trim() === ""}
            >
              Add
            </Button>
          </form>
          <p className="m-0 text-xs text-muted">
            {repos.length} of {MAX_REPOS} repositories.
          </p>
        </div>
      ) : null}

      <div>
        <Button type="button" disabled={pending || !changed} onClick={save}>
          Save scope
        </Button>
      </div>
      {note ? (
        <StatusNote kind={note.ok ? "success" : "error"}>
          {note.text}
        </StatusNote>
      ) : null}
    </section>
  );
}
