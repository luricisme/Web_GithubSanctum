"use client";

import { useId, useState, useTransition } from "react";
import { saveSchedule } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusNote } from "./StatusNote";

// The daily fetch time. Saved with the button, not on every keystroke, because a time is typed in
// parts and half of it is not a time yet.
export function ScheduleForm({
  fetchTime,
  nextFetchLabel,
}: {
  fetchTime: string;
  nextFetchLabel: string | null;
}) {
  const id = useId();
  const [value, setValue] = useState(fetchTime);
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  function submit() {
    startTransition(async () => {
      const result = await saveSchedule({ fetchTime: value });
      setNote(
        result.ok
          ? { ok: true, text: "Saved." }
          : { ok: false, text: result.message },
      );
    });
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-time`}>Fetch time each day</Label>
          <Input
            id={`${id}-time`}
            type="time"
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
            className="w-32"
          />
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          Save
        </Button>
      </div>
      <p className="m-0 text-sm text-ink-2">
        {nextFetchLabel
          ? `Next fetch: ${nextFetchLabel}.`
          : "No fetch is scheduled until GitHub is connected."}
      </p>
      {note ? (
        <StatusNote kind={note.ok ? "success" : "error"}>
          {note.text}
        </StatusNote>
      ) : null}
    </form>
  );
}
