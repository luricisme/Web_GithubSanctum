"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  importRuleSetFile,
  previewRuleSetFile,
  type FilePreview,
} from "@/app/setup/rule-sets/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_FILE_BYTES, MAX_NAME } from "@/lib/rules/limits";
import { StatusNote } from "../StatusNote";

// Import a rule set from a Markdown file in two steps: read and check it (a preview with warnings,
// nothing stored), then create it under a name the user confirms. The browser only reads the file
// as text; the server parses it again.
export function ImportForm() {
  const id = useId();
  const router = useRouter();
  const [text, setText] = useState<string | null>(null);
  const [preview, setPreview] = useState<FilePreview | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reset() {
    setText(null);
    setPreview(null);
    setName("");
    setNote(null);
  }

  async function choose(file: File | undefined) {
    reset();
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setPreview({
        ok: false,
        problems: [
          {
            where: "file",
            message: `The file is larger than ${MAX_FILE_BYTES / 1024} KiB.`,
          },
        ],
      });
      return;
    }
    let content: string;
    try {
      content = await file.text();
    } catch {
      setPreview({
        ok: false,
        problems: [{ where: "file", message: "The file could not be read." }],
      });
      return;
    }
    setText(content);
    startTransition(async () => {
      const result = await previewRuleSetFile({ text: content });
      setPreview(result);
      if (result.ok) setName(result.suggestedName);
    });
  }

  function confirm() {
    if (text === null) return;
    startTransition(async () => {
      const result = await importRuleSetFile({ text, name });
      if (result.ok && result.id) router.push(`/setup/rule-sets/${result.id}`);
      else if (!result.ok) setNote(result.message);
    });
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3"
      aria-busy={pending}
    >
      <h2 id={`${id}-title`} className="m-0 text-lg font-bold">
        Import a rule set
      </h2>
      <p className="m-0 text-sm text-ink-2">
        Choose a Markdown file exported from here. Nothing is created until you
        confirm.
      </p>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-file`}>Rule set file (.md)</Label>
        <Input
          id={`${id}-file`}
          type="file"
          accept=".md,text/markdown,text/plain"
          className="h-auto w-72 max-w-full py-2"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
      </div>

      {preview && !preview.ok ? (
        <div className="flex flex-col gap-2" data-import-problems>
          <StatusNote kind="error">
            This file cannot be imported. Nothing was created.
          </StatusNote>
          <ul className="m-0 list-disc pl-5 text-sm">
            {preview.problems.map((problem, index) => (
              <li key={index}>
                {problem.where[0].toUpperCase() + problem.where.slice(1)}:{" "}
                {problem.message}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {preview?.ok ? (
        <div
          className="flex flex-col gap-3 bw-hair border-ink-rule p-4"
          data-import-preview
        >
          <p className="m-0 text-sm">
            <strong>{preview.name}</strong> has {preview.ruleCount}{" "}
            {preview.ruleCount === 1 ? "rule" : "rules"}. It will be created
            switched on, for all repositories.
          </p>
          {preview.warnings.length > 0 ? (
            <ul className="m-0 list-disc pl-5 text-sm" aria-label="Warnings">
              {preview.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-name`}>Name</Label>
            <Input
              id={`${id}-name`}
              value={name}
              maxLength={MAX_NAME}
              onChange={(event) => setName(event.target.value)}
              className="w-72 max-w-full"
              autoComplete="off"
            />
          </div>
          <div className="flex gap-3">
            <Button
              type="button"
              disabled={pending || name.trim() === ""}
              onClick={confirm}
            >
              Import
            </Button>
            <Button type="button" variant="outline" onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {note ? <StatusNote kind="error">{note}</StatusNote> : null}
    </section>
  );
}
