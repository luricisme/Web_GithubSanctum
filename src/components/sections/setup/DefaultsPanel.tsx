"use client";

import { useState, useTransition } from "react";
import { saveDefaults, saveRepoLanguage } from "@/app/setup/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { VERDICT_LABELS, VERDICTS } from "@/lib/review/limits";
import type { DefaultsPage } from "@/lib/settings/defaults";
import { StatusNote } from "./StatusNote";

export function DefaultsPanel({ page }: { page: DefaultsPage }) {
  const [language, setLanguage] = useState(page.language);
  const [repo, setRepo] = useState("");
  const [repoLanguage, setRepoLanguageText] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [pending, startTransition] = useTransition();

  function run(
    action: () => Promise<{ ok: true } | { ok: false; message: string }>,
    done?: () => void,
  ) {
    startTransition(async () => {
      const result = await action();
      setMessage(
        result.ok
          ? { ok: true, text: "Saved." }
          : { ok: false, text: result.message },
      );
      if (result.ok) done?.();
    });
  }

  const saveOverride = (full: string, value: string | null) => {
    const [owner, name] = full.split("/");
    run(
      () => saveRepoLanguage({ owner, name, language: value }),
      () => {
        setRepo("");
        setRepoLanguageText("");
      },
    );
  };

  return (
    <section aria-labelledby="defaults-title" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 id="defaults-title" className="m-0 text-2xl font-bold">
          Defaults
        </h1>
        <p className="m-0 text-sm text-ink-2">
          Where a review or a fix starts. Nothing is sent until you confirm it.
        </p>
      </header>

      <div className="flex max-w-prose flex-col gap-1">
        <Label htmlFor="default-verdict">Default review verdict</Label>
        <Select
          id="default-verdict"
          defaultValue={page.verdict}
          disabled={pending}
          onChange={(event) =>
            run(() => saveDefaults({ defaultVerdict: event.target.value }))
          }
        >
          {VERDICTS.map((verdict) => (
            <option key={verdict} value={verdict}>
              {VERDICT_LABELS[verdict]}
            </option>
          ))}
        </Select>
      </div>

      <form
        className="flex max-w-prose flex-col gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => saveDefaults({ draftLanguage: language }));
        }}
      >
        <Label htmlFor="draft-language">Language of AI drafts</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            id="draft-language"
            value={language}
            onChange={(event) => setLanguage(event.target.value)}
            maxLength={40}
            required
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={pending}>
            Save language
          </Button>
        </div>
      </form>

      <div className="flex max-w-prose flex-col gap-2">
        <h2 className="m-0 text-lg font-bold">Language per repository</h2>
        {page.overrides.length > 0 ? (
          <ul className="m-0 flex list-none flex-col p-0">
            {page.overrides.map((override) => {
              const full = `${override.owner}/${override.name}`;
              return (
                <li
                  key={full}
                  className="flex flex-wrap items-center justify-between gap-2 bw-b-hair py-2 text-sm"
                >
                  <span className="wrap-anywhere">
                    {full}: {override.language}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={pending}
                    aria-label={`Remove the language of ${full}`}
                    onClick={() => saveOverride(full, null)}
                  >
                    Remove
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {page.repositories.length > 0 ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              saveOverride(repo, repoLanguage);
            }}
          >
            <div className="flex max-w-full flex-col gap-1">
              <Label htmlFor="override-repo">Repository</Label>
              <Select
                id="override-repo"
                value={repo}
                required
                onChange={(event) => setRepo(event.target.value)}
              >
                <option value="">Choose…</option>
                {page.repositories.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="override-language">Its language</Label>
              <Input
                id="override-language"
                value={repoLanguage}
                maxLength={40}
                required
                onChange={(event) => setRepoLanguageText(event.target.value)}
              />
            </div>
            <Button type="submit" variant="outline" disabled={pending}>
              Add
            </Button>
          </form>
        ) : (
          <p className="m-0 text-sm text-ink-2">
            No repositories yet. Fetch the inbox first.
          </p>
        )}
      </div>
      {message ? (
        <StatusNote kind={message.ok ? "success" : "error"}>
          {message.text}
        </StatusNote>
      ) : null}
    </section>
  );
}
