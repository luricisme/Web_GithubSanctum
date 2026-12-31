"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { saveKeys, type SaveKeysResult } from "@/app/welcome/actions";
import { StatusNote } from "@/components/sections/setup/StatusNote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  KEY_FIELDS,
  NO_ANSWER,
  ZEPHYR_SAVED,
  type KeyService,
} from "@/lib/keys/messages";
import { KEY_HELP } from "./KeyHelp";

const SAVED: Record<KeyService, string> = {
  github: "A GitHub key is saved.",
  jira: "The Jira keys are saved.",
  zephyr: ZEPHYR_SAVED,
};

// The keys of one service (specs/014-desktop-app/contracts/keys-ui.md, "Form"). The page is told only
// whether a key is saved, so there is nothing to prefill and nothing to show of it.
export function KeyForm({
  service,
  saved,
}: {
  service: KeyService;
  saved: boolean;
}) {
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<"start" | "replacing" | "cancelled">(
    "start",
  );
  const [result, setResult] = useState<SaveKeysResult | null>(null);
  const [pending, startTransition] = useTransition();
  const replacing = step === "replacing";
  const open = !saved || replacing;
  const errors = result?.errors ?? {};

  // After an answer: the first wrong field, or the answer itself once the form has gone.
  useEffect(() => {
    if (result?.errors)
      form.current
        ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
        ?.focus();
    else if (result?.ok) status.current?.focus();
  }, [result]);

  function submit(element: HTMLFormElement) {
    const fields = Object.fromEntries(
      KEY_FIELDS[service].map(({ name }) => [
        name,
        String(new FormData(element).get(name) ?? ""),
      ]),
    );
    startTransition(async () => {
      const answer = await saveKeys({ service, fields }).catch(() => ({
        ok: false,
        message: NO_ANSWER,
      }));
      for (const { name, secret } of KEY_FIELDS[service])
        if (secret)
          (element.elements.namedItem(name) as HTMLInputElement).value = "";
      setResult(answer);
      if (answer.ok) setStep("start");
    });
  }

  if (!open)
    return (
      <div className="flex flex-col items-start gap-3">
        <div ref={status} tabIndex={-1}>
          <StatusNote kind="success">
            {(result?.ok && result.message) || SAVED[service]}
          </StatusNote>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          autoFocus={step === "cancelled"}
          aria-label={`Replace the ${KEY_NAME[service]} key`}
          onClick={() => {
            setResult(null);
            setStep("replacing");
          }}
        >
          Replace
        </Button>
      </div>
    );

  return (
    <form
      ref={form}
      noValidate
      autoComplete="off"
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit(event.currentTarget);
      }}
    >
      <p className="m-0 text-sm text-ink-2">{KEY_HELP[service]}</p>
      {KEY_FIELDS[service].map(({ name, label, secret }, index) => (
        <div key={name} className="flex flex-col gap-1">
          <Label htmlFor={`${id}-${name}`}>{label}</Label>
          <Input
            id={`${id}-${name}`}
            name={name}
            type={secret ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            // Replace was pressed and has gone: its form takes the focus over.
            autoFocus={replacing && index === 0}
            aria-invalid={errors[name] ? true : undefined}
            aria-describedby={errors[name] ? `${id}-${name}-error` : undefined}
            className="w-full sm:max-w-md"
          />
          {errors[name] ? (
            <p
              id={`${id}-${name}-error`}
              className="m-0 w-fit rounded-control bg-destructive-bg px-2 py-1 text-sm text-destructive"
            >
              {errors[name]}
            </p>
          ) : null}
        </div>
      ))}
      {result?.message && !result.ok ? (
        <StatusNote kind="error">{result.message}</StatusNote>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Checking…" : `Save ${KEY_NAME[service]}`}
        </Button>
        {replacing ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={() => {
              setResult(null);
              setStep("cancelled");
            }}
          >
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}

const KEY_NAME: Record<KeyService, string> = {
  github: "GitHub",
  jira: "Jira",
  zephyr: "Zephyr",
};
