"use client";

import Link from "next/link";
import { AlertTriangleIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";
import {
  previewEffectiveRules,
  type PreviewResult,
} from "@/app/setup/rule-sets/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { Conflict, RuleRef } from "@/lib/rules/conflicts";
import { StatusNote } from "../StatusNote";

const LEFT_OUT = {
  off: "switched off",
  other_repositories: "applies only to other repositories",
} as const;

const ruleLink = (ref: RuleRef) => (
  <Link
    href={`/setup/rule-sets/${ref.setId}#rule-${ref.ruleId}`}
    className="text-ink underline underline-offset-4"
  >
    {ref.title} ({ref.setName}, {ref.severity})
  </Link>
);

// "What would a run use for this repository?": the enabled sets that apply, the ones left out and
// why, and duplicate or severity-conflict flags. Reads only; nothing is stored or sent anywhere.
export function EffectivePreview({ repositories }: { repositories: string[] }) {
  const id = useId();
  const [repo, setRepo] = useState("");
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [pending, startTransition] = useTransition();

  function show(name: string) {
    startTransition(async () =>
      setResult(await previewEffectiveRules({ repo: name })),
    );
  }

  const rules = result?.ok ? result.rules : null;
  const flags: Conflict[] = rules?.conflicts ?? [];

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3"
      aria-busy={pending}
    >
      <h2 id={`${id}-title`} className="m-0 text-lg font-bold">
        Effective rules preview
      </h2>
      <p className="m-0 text-sm text-ink-2">
        Choose a repository to see exactly which rules a run on one of its pull
        requests would use.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const name = typed.trim() || repo;
          if (name) show(name);
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-repo`}>Repository</Label>
          <Select
            id={`${id}-repo`}
            value={repo}
            onChange={(event) => {
              setRepo(event.target.value);
              setTyped("");
            }}
            className="w-72 max-w-full"
          >
            <option value="">Choose…</option>
            {repositories.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-typed`}>Or type owner/name</Label>
          <Input
            id={`${id}-typed`}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            className="w-72 max-w-full"
            autoComplete="off"
          />
        </div>
        <Button
          type="submit"
          disabled={pending || (typed.trim() === "" && repo === "")}
        >
          Show rules
        </Button>
      </form>

      {result && !result.ok ? (
        <StatusNote kind="error">{result.message}</StatusNote>
      ) : null}

      {result?.ok && rules ? (
        <div
          className="flex flex-col gap-4"
          role="region"
          aria-label={`Rules for ${result.repo}`}
          data-preview={result.repo}
        >
          <p className="m-0 text-sm text-ink-2">
            Compared by title and file scope only.
          </p>
          {rules.used.length === 0 ? (
            <StatusNote kind="info">
              No rules apply. A run would use general good practice.
            </StatusNote>
          ) : (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-base font-bold">Used</h3>
              {rules.used.map(({ set, rules: list }) => (
                <div key={set.id} className="flex flex-col gap-1">
                  <p className="m-0 text-sm font-bold">{set.name}</p>
                  {list.length === 0 ? (
                    <p className="m-0 text-sm text-ink-2">
                      No rules in this set.
                    </p>
                  ) : (
                    <ul className="m-0 list-none bw-t-hair p-0">
                      {list.map((rule) => (
                        <li
                          key={rule.id}
                          className="flex flex-wrap items-center gap-2 bw-b-hair py-1 text-sm"
                        >
                          <span>{rule.title}</span>
                          <Badge variant="secondary">{rule.severity}</Badge>
                          <span className="text-ink-2">
                            {rule.fileScope.length > 0
                              ? rule.fileScope.join(", ")
                              : "all files"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
          {rules.leftOut.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="m-0 text-base font-bold">Left out</h3>
              <ul className="m-0 list-none p-0 text-sm">
                {rules.leftOut.map(({ set, reason }) => (
                  <li key={set.id}>
                    {set.name}: {LEFT_OUT[reason]}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {flags.length > 0 ? (
            <div className="flex flex-col gap-1">
              <h3 className="m-0 text-base font-bold">Flags</h3>
              <ul
                className="m-0 list-none p-0 text-sm"
                aria-label="Flagged rules"
              >
                {flags.map((flag, index) => (
                  <li key={index} className="flex items-start gap-2 py-1">
                    <AlertTriangleIcon
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-ci-pending"
                    />
                    <span>
                      <strong>
                        {flag.kind === "duplicate"
                          ? "Duplicate"
                          : "Severity conflict"}
                        :
                      </strong>{" "}
                      {ruleLink(flag.a)} and {ruleLink(flag.b)}
                    </span>
                  </li>
                ))}
              </ul>
              {rules.moreConflicts > 0 ? (
                <p className="m-0 text-sm text-ink-2">
                  and {rules.moreConflicts} more.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
