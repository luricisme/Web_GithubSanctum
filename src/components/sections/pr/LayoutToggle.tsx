"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setDiffLayout } from "@/app/pr/actions";
import { Button } from "@/components/ui/button";
import type { DiffLayout } from "@/lib/settings/schema";

// Unified or split, saved for every pull request. The page is drawn on the server, so a change is
// saved and the page asked to draw again; the button changes at once, and goes back with a short
// message if the save is refused. Below 768 px split cannot fit two columns, so the page shows
// unified there and says so (the CSS in FileSection does the switch, this note explains it).
export function LayoutToggle({ layout }: { layout: DiffLayout }) {
  const router = useRouter();
  const [current, setCurrent] = useState<DiffLayout>(layout);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const choose = (next: DiffLayout) => {
    if (next === current) return;
    const before = current;
    setCurrent(next);
    setMessage(null);
    startTransition(async () => {
      const result = await setDiffLayout({ layout: next });
      if (!result.ok) {
        setCurrent(before);
        setMessage(result.message);
        return;
      }
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div role="group" aria-label="Diff layout" className="flex gap-1">
        {(["unified", "split"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            size="xs"
            variant={current === value ? "default" : "outline"}
            aria-pressed={current === value}
            onClick={() => choose(value)}
            className="capitalize"
          >
            {value}
          </Button>
        ))}
      </div>
      {current === "split" ? (
        <p className="m-0 text-xs text-muted md:hidden">
          Split needs a wider screen, so unified is shown here.
        </p>
      ) : null}
      <p
        role="status"
        className={
          message
            ? "m-0 inline-block rounded-control bg-destructive-bg px-2 py-1 text-xs text-destructive"
            : "sr-only"
        }
      >
        {pending ? "Saving the layout" : message}
      </p>
    </div>
  );
}
