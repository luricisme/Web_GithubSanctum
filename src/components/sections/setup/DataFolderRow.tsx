"use client";

import { useState, useTransition } from "react";
import { openDataFolder } from "@/app/setup/connections/key-actions";
import { Button } from "@/components/ui/button";
import { StatusNote } from "./StatusNote";

// Where the desktop app keeps its data (feature 014). The folder is chosen in the installer.
export function DataFolderRow({ path }: { path: string }) {
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <section
      aria-labelledby="data-folder"
      className="grid gap-1 bw-b-hair py-3 sm:grid-cols-[10rem_1fr] sm:gap-4"
    >
      <h2 id="data-folder" className="m-0 text-sm font-bold">
        Data folder
      </h2>
      <div className="flex min-w-0 flex-col items-start gap-3">
        <p className="m-0 text-sm text-ink-2">
          Your drafts, rules, settings and encrypted keys are here:
          <code className="block font-mono break-all">{path}</code>
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await openDataFolder().catch(() => ({
                ok: false,
              }));
              setFailed(!result.ok);
            })
          }
        >
          Open folder
        </Button>
        {failed ? (
          <StatusNote kind="error">
            The folder could not be opened. Open it in File Explorer instead.
          </StatusNote>
        ) : null}
      </div>
    </section>
  );
}
