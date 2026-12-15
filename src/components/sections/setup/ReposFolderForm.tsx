"use client";

import { useId, useState, useTransition } from "react";
import { checkReposFolder, saveReposFolder } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusNote } from "./StatusNote";

type Result = { ok: boolean; message?: string; lines: string[] };

// Where the clones live (and will be made later). Check never changes anything; Save keeps the old
// folder unless the new one exists and can be written to.
export function ReposFolderForm({ saved }: { saved: string | null }) {
  const id = useId();
  const [value, setValue] = useState(saved ?? "");
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: (input: { path: string }) => Promise<Result>) {
    startTransition(async () => {
      setResult(await action({ path: value }));
    });
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(saveReposFolder);
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-full flex-col gap-1 sm:w-auto">
          <Label htmlFor={`${id}-folder`}>Repos folder</Label>
          <Input
            id={`${id}-folder`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="C:\Code\repos"
            aria-describedby={`${id}-help`}
            className="w-full font-mono sm:w-96"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => run(checkReposFolder)}
        >
          Check folder
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
      </div>
      <p id={`${id}-help`} className="m-0 text-xs text-muted">
        The folder that holds, or will hold, your clones. Checking only looks;
        nothing is cloned or changed.
        {saved ? ` Saved folder: ${saved}` : " No folder is saved yet."}
      </p>
      {result ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          {result.message ? (
            <StatusNote kind={result.ok ? "success" : "error"}>
              {result.message}
            </StatusNote>
          ) : null}
          {result.lines.length > 0 ? (
            <ul className="m-0 list-none p-0 text-sm">
              {result.lines.map((line) => (
                <li key={line} className="break-all">
                  {line}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
