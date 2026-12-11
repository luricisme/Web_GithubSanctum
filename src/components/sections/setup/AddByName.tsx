"use client";

import { useId, useState, useTransition } from "react";
import { addRuleByName } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  mode: "all_except_hidden" | "only_selected";
  onResult: (message: { ok: boolean; text: string } | null) => void;
};

// For an owner or repository the list does not show (contracts/setup-page.md, "Add by name").
export function AddByName({ mode, onResult }: Props) {
  const id = useId();
  const [value, setValue] = useState("");
  const [pending, startTransition] = useTransition();
  const verb = mode === "only_selected" ? "Select" : "Hide";

  function submit() {
    startTransition(async () => {
      const result = await addRuleByName({ value });
      if (result.ok) setValue("");
      onResult({
        ok: result.ok,
        text:
          result.message ?? (result.ok ? "Saved." : "That could not be saved."),
      });
    });
  }

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-name`}>{verb} by name</Label>
        <Input
          id={`${id}-name`}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="owner or owner/repo"
          className="w-64 max-w-full"
        />
      </div>
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending || value.trim() === ""}
      >
        {verb}
      </Button>
    </form>
  );
}
