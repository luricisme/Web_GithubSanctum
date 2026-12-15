"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  createRuleSet,
  deleteRuleSet,
  duplicateRuleSet,
  setRuleSetEnabled,
} from "@/app/setup/rule-sets/actions";
import { HairlineFigure } from "@/components/illustrations/HairlineFigure";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { scopeSummary, type RuleSetRow } from "@/lib/rules/rows";
import { MAX_NAME } from "@/lib/rules/limits";
import { StatusNote } from "../StatusNote";
import { DeleteConfirm } from "./DeleteConfirm";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function RuleSetList({
  sets,
  extraActions,
}: {
  sets: RuleSetRow[];
  /** Buttons beside New rule set, for example Add a starter set. */
  extraActions?: React.ReactNode;
}) {
  const router = useRouter();
  const nameId = useId();
  const [name, setName] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run(
    work: () => Promise<{ ok: boolean; message?: string; id?: number }>,
    then?: (id?: number) => void,
  ) {
    startTransition(async () => {
      const result = await work();
      setNote(
        result.ok ? null : { ok: false, text: result.message ?? "Not saved." },
      );
      if (result.ok) then?.(result.id);
    });
  }

  const form = (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => createRuleSet({ name }),
          (id) => {
            setName("");
            router.push(`/setup/rule-sets/${id}`);
          },
        );
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={nameId}>New rule set</Label>
        <Input
          id={nameId}
          value={name}
          maxLength={MAX_NAME}
          onChange={(event) => setName(event.target.value)}
          placeholder="Name, for example TypeScript basics"
          className="w-72 max-w-full"
          autoComplete="off"
        />
      </div>
      <Button type="submit" disabled={pending || name.trim() === ""}>
        Create
      </Button>
      {extraActions}
    </form>
  );

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      {sets.length === 0 ? (
        <section
          aria-labelledby="rule-sets-empty-title"
          className="grid justify-items-center gap-4 bw-t-hair border-rule px-4 py-10 text-center"
        >
          <HairlineFigure figure="empty" />
          <h2 id="rule-sets-empty-title" className="text-lg">
            No rule sets yet
          </h2>
          <p className="max-w-md text-sm text-ink-2">
            A rule set is a named group of your own review rules: a title, why
            it matters, how serious it is, and optionally which files it covers.
            Without any, a review uses general good practice.
          </p>
        </section>
      ) : (
        <ul className="m-0 list-none bw-t-hair border-rule p-0">
          {sets.map((row) => (
            <li
              key={row.id}
              data-rule-set={row.name}
              className="grid gap-2 bw-b-hair py-3 md:grid-cols-[1fr_auto] md:items-center"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <Link
                  href={`/setup/rule-sets/${row.id}`}
                  className="w-fit font-bold text-ink underline underline-offset-4"
                >
                  {row.name}
                </Link>
                <p className="m-0 text-sm text-ink-2">
                  {plural(row.ruleCount, "rule")} · {scopeSummary(row)} ·{" "}
                  {row.enabled ? "On" : "Off"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    checked={row.enabled}
                    disabled={pending}
                    aria-label={`${row.name} on`}
                    onChange={(event) =>
                      run(() =>
                        setRuleSetEnabled({
                          id: row.id,
                          version: row.version,
                          enabled: event.target.checked,
                        }),
                      )
                    }
                  />
                  <span aria-hidden="true">On</span>
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  aria-label={`Duplicate ${row.name}`}
                  onClick={() => run(() => duplicateRuleSet({ id: row.id }))}
                >
                  Duplicate
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/setup/rule-sets/${row.id}/export`}
                    download
                    aria-label={`Export ${row.name}`}
                  >
                    Export
                  </a>
                </Button>
                <DeleteConfirm
                  label={`Delete rule set ${row.name}`}
                  question={`Delete "${row.name}" and its ${plural(row.ruleCount, "rule")}?`}
                  pending={pending}
                  onConfirm={() => run(() => deleteRuleSet({ id: row.id }))}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {form}
      {note ? (
        <StatusNote kind={note.ok ? "success" : "error"}>
          {note.text}
        </StatusNote>
      ) : null}
    </div>
  );
}
