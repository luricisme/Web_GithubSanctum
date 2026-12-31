"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { setAutostart, setOpenBrowser } from "@/app/setup/actions";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { SchedulePage } from "@/lib/settings/schedule-page";
import { StatusNote } from "./StatusNote";

// Start at Windows sign-in and the optional browser tab, in the desktop app its window. A change is shown at once and reverts by
// itself, with a message, when Windows does not keep it.
export function SignInControls({ signIn }: { signIn: SchedulePage["signIn"] }) {
  const id = useId();
  const [autostart, showAutostart] = useOptimistic(signIn.autostart);
  const [openBrowser, showOpenBrowser] = useOptimistic(signIn.openBrowser);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const unavailable = signIn.disabledReason !== null;

  function change(
    show: () => void,
    action: () => Promise<{ ok: boolean; message?: string }>,
  ) {
    startTransition(async () => {
      show();
      const result = await action();
      setError(
        result.ok ? null : (result.message ?? "That could not be changed."),
      );
    });
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <div className="flex items-start gap-3">
        <Switch
          id={`${id}-autostart`}
          checked={autostart}
          disabled={pending || unavailable}
          aria-describedby={`${id}-autostart-help`}
          onChange={(event) => {
            const next = event.target.checked;
            change(
              () => {
                showAutostart(next);
                if (!next) showOpenBrowser(false);
              },
              () => setAutostart({ enabled: next }),
            );
          }}
        />
        <div>
          <Label htmlFor={`${id}-autostart`}>
            Start when I sign in to Windows
          </Label>
          <p id={`${id}-autostart-help`} className="m-0 text-xs text-muted">
            Runs the app in the background when you sign in. No window opens. On
            by default; switch it off here to stop it.
            {signIn.disabledReason ? ` ${signIn.disabledReason}.` : ""}
          </p>
        </div>
      </div>

      <div className="flex items-start gap-3">
        <Switch
          id={`${id}-browser`}
          checked={openBrowser}
          disabled={pending || unavailable || !autostart}
          aria-describedby={`${id}-browser-help`}
          onChange={(event) => {
            const next = event.target.checked;
            change(
              () => showOpenBrowser(next),
              () => setOpenBrowser({ enabled: next }),
            );
          }}
        />
        <div>
          <Label htmlFor={`${id}-browser`}>
            {signIn.desktop
              ? "Open the window at sign-in"
              : "Open the inbox in the browser at sign-in"}
          </Label>
          <p id={`${id}-browser-help`} className="m-0 text-xs text-muted">
            {signIn.desktop
              ? "Also opens the app's window when you sign in."
              : "Also opens the inbox in your default browser when you sign in."}
            {signIn.disabledReason ? ` ${signIn.disabledReason}.` : ""}
            {!signIn.disabledReason && !autostart
              ? " Turn on start at sign-in first."
              : ""}
          </p>
        </div>
      </div>

      {signIn.note ? <StatusNote>{signIn.note}</StatusNote> : null}
      {error ? <StatusNote kind="error">{error}</StatusNote> : null}
    </div>
  );
}
