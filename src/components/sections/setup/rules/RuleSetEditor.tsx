"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  deleteRule,
  deleteRuleSet,
  renameRuleSet,
  setRuleSetEnabled,
} from "@/app/setup/rule-sets/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MAX_NAME, MAX_RULES_PER_SET } from "@/lib/rules/limits";
import type { RuleSetView, RuleView } from "@/lib/rules/schema";
import { StatusNote } from "../StatusNote";
import { DeleteConfirm } from "./DeleteConfirm";
import { RuleForm } from "./RuleForm";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function RuleSetEditor({
  set,
  scopeEditor,
}: {
  set: RuleSetView;
  /** The scope controls. */
  scopeEditor?: React.ReactNode;
}) {
  const router = useRouter();
  const nameId = useId();
  const [name, setName] = useState(set.name);
  // `null`: no form; `"new"`: a new rule; a rule: its edit form.
  const [editing, setEditing] = useState<RuleView | "new" | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run(
    work: () => Promise<{ ok: boolean; message?: string }>,
    then?: () => void,
  ) {
    startTransition(async () => {
      const result = await work();
      setNote(
        result.ok
          ? { ok: true, text: "Saved." }
          : { ok: false, text: result.message ?? "Not saved." },
      );
      if (result.ok) then?.();
    });
  }

  return (
    <div className="flex flex-col gap-6" aria-busy={pending}>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => renameRuleSet({ id: set.id, version: set.version, name }));
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor={nameId}>Name</Label>
          <Input
            id={nameId}
            value={name}
            maxLength={MAX_NAME}
            onChange={(event) => setName(event.target.value)}
            className="w-72 max-w-full"
            autoComplete="off"
          />
        </div>
        <Button
          type="submit"
          variant="outline"
          disabled={pending || name.trim() === "" || name.trim() === set.name}
        >
          Rename
        </Button>
        <label className="flex h-10 items-center gap-2 text-sm">
          <Switch
            checked={set.enabled}
            disabled={pending}
            onChange={(event) =>
              run(() =>
                setRuleSetEnabled({
                  id: set.id,
                  version: set.version,
                  enabled: event.target.checked,
                }),
              )
            }
          />
          {set.enabled ? "On" : "Off"}
        </label>
        <DeleteConfirm
          label={`Delete rule set ${set.name}`}
          question={`Delete "${set.name}" and its ${plural(set.rules.length, "rule")}?`}
          pending={pending}
          onConfirm={() =>
            run(
              () => deleteRuleSet({ id: set.id }),
              () => router.push("/setup/rule-sets"),
            )
          }
        />
      </form>

      {scopeEditor}

      <section aria-labelledby="rules-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="rules-title" className="m-0 text-lg font-bold">
            Rules ({set.rules.length})
          </h2>
          {editing === null ? (
            <Button
              type="button"
              disabled={set.rules.length >= MAX_RULES_PER_SET}
              onClick={() => setEditing("new")}
            >
              Add rule
            </Button>
          ) : null}
        </div>
        {editing !== null ? (
          <RuleForm
            key={editing === "new" ? "new" : editing.id}
            ruleSetId={set.id}
            rule={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : null}
        {set.rules.length === 0 && editing === null ? (
          <p className="m-0 text-sm text-ink-2">
            This rule set has no rules yet.
          </p>
        ) : (
          <ul className="m-0 list-none bw-t-hair border-rule p-0">
            {set.rules.map((rule) => (
              <li
                key={rule.id}
                id={`rule-${rule.id}`}
                data-rule={rule.title}
                className="grid gap-2 bw-b-hair py-3 md:grid-cols-[1fr_auto] md:items-start"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="m-0 flex flex-wrap items-center gap-2 font-bold">
                    <span>{rule.title}</span>
                    <Badge variant="secondary">{rule.severity}</Badge>
                  </p>
                  <p className="m-0 text-sm text-ink-2">
                    {rule.fileScope.length > 0
                      ? `Files: ${rule.fileScope.join(", ")}`
                      : "All files"}
                  </p>
                  {rule.rationale ? (
                    <p className="m-0 line-clamp-2 whitespace-pre-line text-sm">
                      {rule.rationale}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Edit rule ${rule.title}`}
                    onClick={() => setEditing(rule)}
                  >
                    Edit
                  </Button>
                  <DeleteConfirm
                    label={`Delete rule ${rule.title}`}
                    question={`Delete "${rule.title}"?`}
                    pending={pending}
                    onConfirm={() => run(() => deleteRule({ id: rule.id }))}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {note ? (
        <StatusNote kind={note.ok ? "success" : "error"}>
          {note.text}
        </StatusNote>
      ) : null}
      <Link
        href="/setup/rule-sets"
        className="w-fit text-sm text-ink-2 underline underline-offset-4"
      >
        Back to rule sets
      </Link>
    </div>
  );
}
