"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { sendTestNotification, setNotifications } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StatusNote } from "./StatusNote";

// The notification switch and the test button. When notifications cannot work here the reason is
// written next to the disabled controls, so a disabled control is never a mystery.
export function NotificationControls({
  enabled: savedEnabled,
  disabledReason,
}: {
  enabled: boolean;
  disabledReason: string | null;
}) {
  const id = useId();
  const [enabled, showEnabled] = useOptimistic(savedEnabled);
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const disabled = pending || disabledReason !== null;

  function toggle(next: boolean) {
    startTransition(async () => {
      showEnabled(next);
      const result = await setNotifications({ enabled: next });
      setNote(result.ok ? null : { ok: false, text: result.message });
    });
  }

  function test() {
    startTransition(async () => {
      const result = await sendTestNotification();
      setNote({
        ok: result.ok,
        text: result.message ?? (result.ok ? "Sent." : "Could not send."),
      });
    });
  }

  return (
    <div className="flex flex-col gap-3" aria-busy={pending}>
      <div className="flex items-start gap-3">
        <Switch
          id={`${id}-notify`}
          checked={enabled}
          disabled={disabled}
          aria-describedby={`${id}-help`}
          onChange={(event) => toggle(event.target.checked)}
        />
        <div>
          <Label htmlFor={`${id}-notify`}>
            Notify me after the daily fetch
          </Label>
          <p id={`${id}-help`} className="m-0 text-xs text-muted">
            Shows one Windows notification with counts only, such as 2 review
            requests. Never a title or a name.
            {disabledReason ? ` ${disabledReason}.` : ""}
          </p>
        </div>
      </div>
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={test}
        >
          Send a test notification
        </Button>
      </div>
      {note ? (
        <StatusNote kind={note.ok ? "success" : "error"}>
          {note.text}
        </StatusNote>
      ) : null}
    </div>
  );
}
