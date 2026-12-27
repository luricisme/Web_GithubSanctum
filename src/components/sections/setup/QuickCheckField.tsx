"use client";

import { useId, useState, useTransition } from "react";
import { setQuickCheck } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusNote } from "./StatusNote";

// The quick check command of one repository (feature 009, spec FR-011). It runs only when I press Run quick
// check in the apply step, as a program with arguments and no shell, so a command that needs `&&` or `|` is
// refused here with the reason.
export function QuickCheckField({
  owner,
  name,
  saved,
}: {
  owner: string;
  name: string;
  saved: string | null;
}) {
  const id = useId();
  const [value, setValue] = useState(saved ?? "");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const changed = value.trim() !== (saved ?? "");

  function save(command: string) {
    startTransition(async () => {
      const result = await setQuickCheck({ owner, name, command });
      setMessage(
        result.ok
          ? { ok: true, text: command.trim() === "" ? "Cleared." : "Saved." }
          : { ok: false, text: result.message },
      );
      if (result.ok && command.trim() === "") setValue("");
    });
  }

  return (
    <details className="basis-full sm:col-span-full">
      <summary className="cursor-pointer text-xs text-ink-2">
        Quick check{saved ? ": set" : ": none"}
      </summary>
      <form
        className="mt-2 flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          save(value);
        }}
      >
        <Label htmlFor={`${id}-qc`} className="text-xs text-ink-2">
          Command for {owner}/{name}
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`${id}-qc`}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={
              'node scripts/check.mjs  or  powershell -NoProfile -Command "npm test"'
            }
            spellCheck={false}
            autoComplete="off"
            className="min-w-0 flex-1 font-mono"
            aria-describedby={`${id}-hint`}
          />
          <Button type="submit" size="xs" disabled={pending || !changed}>
            Save
          </Button>
          {saved ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={pending}
              onClick={() => save("")}
            >
              Clear
            </Button>
          ) : null}
        </div>
        <p id={`${id}-hint`} className="m-0 text-xs text-muted">
          Runs in the pull request&apos;s worktree only when you press the
          button. No shell: a program and its arguments, in a script of your own
          if you need more.
        </p>
        {message ? (
          <StatusNote kind={message.ok ? "success" : "error"}>
            {message.text}
          </StatusNote>
        ) : null}
      </form>
    </details>
  );
}
