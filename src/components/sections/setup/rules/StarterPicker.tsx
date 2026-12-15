"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { addStarterSet } from "@/app/setup/rule-sets/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { STARTER_SETS } from "@/lib/rules/starters";
import { StatusNote } from "../StatusNote";

// The four starter sets. Each can be read before it is added; adding creates an ordinary rule set
// of its own (the starter never changes), and the editor opens on it.
export function StarterPicker() {
  const id = useId();
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function add(key: string) {
    startTransition(async () => {
      const result = await addStarterSet({ key });
      if (result.ok && result.id) router.push(`/setup/rule-sets/${result.id}`);
      else if (!result.ok) setNote(result.message);
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-2">
      <h2 id={`${id}-title`} className="m-0 text-lg font-bold">
        Add a starter set
      </h2>
      <p className="m-0 text-sm text-ink-2">
        A starting point you can edit. Read the rules first if you like.
      </p>
      <ul className="m-0 list-none bw-t-hair border-rule p-0">
        {STARTER_SETS.map((starter) => (
          <li
            key={starter.key}
            data-starter={starter.key}
            className="bw-b-hair py-3"
          >
            <details>
              <summary className="cursor-pointer text-sm font-bold">
                {starter.name}{" "}
                <Badge variant="outline">{starter.rules.length} rules</Badge>
              </summary>
              <p className="mt-2 mb-1 text-sm text-ink-2">
                {starter.description}
              </p>
              <ul className="m-0 list-disc pl-5 text-sm">
                {starter.rules.map((rule) => (
                  <li key={rule.title}>
                    {rule.title}{" "}
                    <span className="text-ink-2">({rule.severity})</span>
                  </li>
                ))}
              </ul>
            </details>
            <div className="mt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pending}
                aria-label={`Add the ${starter.name} starter set`}
                onClick={() => add(starter.key)}
              >
                Add
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {note ? <StatusNote kind="error">{note}</StatusNote> : null}
    </section>
  );
}
