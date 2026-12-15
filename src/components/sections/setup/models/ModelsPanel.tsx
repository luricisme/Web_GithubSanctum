"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { readModelList, saveModelChoices } from "@/app/setup/models/actions";
import { Button } from "@/components/ui/button";
import {
  modelStatus,
  selectableModels,
  type ModelSettingsView,
} from "@/lib/models/settings";
import { StatusNote } from "../StatusNote";
import { DefaultsForm } from "./DefaultsForm";
import { ModelRow } from "./ModelRow";

// The Models section: the stored state at once, then a read of Copilot CLI on open and on Read
// again (no prompt, no AI run). Ticks and defaults save as soon as they change.
export function ModelsPanel({
  initial,
  readAgo: initialAgo,
}: {
  initial: ModelSettingsView;
  readAgo: string | null;
}) {
  const [settings, setSettings] = useState(initial);
  const [readAgo, setReadAgo] = useState(initialAgo);
  const [reading, setReading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  async function read() {
    setReading(true);
    setFailure(null);
    const result = await readModelList();
    if (result.ok) {
      setSettings(result.settings);
      setReadAgo(result.readAgo);
    } else setFailure(result.message);
    setReading(false);
  }

  // Opening the section reads Copilot once; the server joins reads that overlap.
  useEffect(() => {
    let cancelled = false;
    void readModelList().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setSettings(result.settings);
        setReadAgo(result.readAgo);
      } else setFailure(result.message);
      setReading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function save(next: {
    ticked: string[];
    reviewDefault: string | null;
    resolveDefault: string | null;
  }) {
    startSaving(async () => {
      const result = await saveModelChoices(next);
      if (result.ok) {
        setSettings((current) => ({ ...current, ...next }));
        setNote(null);
      } else setNote(result.message);
    });
  }

  const choices = (over: Partial<ModelSettingsView> = {}) => ({
    ticked: settings.ticked,
    reviewDefault: settings.reviewDefault,
    resolveDefault: settings.resolveDefault,
    ...over,
  });

  const list = settings.list;
  const usable = selectableModels(settings);
  const known = new Set(list?.models.map((m) => m.id));
  // Ticked models Copilot no longer lists stay visible, flagged, until the user unticks them.
  const stray = settings.ticked.filter((id) => !known.has(id));
  const names = Object.fromEntries(
    (list?.models ?? []).map((m) => [m.id, m.name]),
  );
  const current = list?.models.find(
    (m) => m.id === list.currentModelId && m.enabled,
  );
  const needsDefaults =
    settings.reviewDefault === null ||
    settings.resolveDefault === null ||
    !usable.some((m) => m.id === settings.reviewDefault) ||
    !usable.some((m) => m.id === settings.resolveDefault);

  return (
    <div className="flex flex-col gap-6" aria-busy={reading || saving}>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={reading}
          onClick={() => void read()}
        >
          Read again
        </Button>
        <p role="status" className="m-0 text-sm text-ink-2">
          {reading
            ? "Reading the models from Copilot…"
            : readAgo
              ? `Read ${readAgo}.`
              : "The list has not been read yet."}
        </p>
      </div>
      {failure ? (
        <StatusNote kind="error">
          {failure} <Link href="/setup/connections">Open Connections</Link>
          {list ? " The last list that was read is shown below." : ""}
        </StatusNote>
      ) : null}
      {note ? <StatusNote kind="error">{note}</StatusNote> : null}

      <section
        aria-labelledby="models-list-title"
        className="flex flex-col gap-2"
      >
        <h2 id="models-list-title" className="m-0 text-lg font-bold">
          Models in the run panel
        </h2>
        {list === null ? (
          <p className="m-0 text-sm text-ink-2">
            {reading
              ? "Models appear here when Copilot answers."
              : "No models to show yet. Read again once Copilot CLI is installed and signed in."}
          </p>
        ) : list.models.length === 0 && stray.length === 0 ? (
          <p className="m-0 text-sm text-ink-2">
            Copilot offers no models for this account.
          </p>
        ) : (
          <ul className="m-0 list-none bw-t-hair border-rule p-0">
            {list.models.map((model) => (
              <ModelRow
                key={model.id}
                model={model}
                ticked={settings.ticked.includes(model.id)}
                status={modelStatus(settings, model.id)}
                disabled={saving}
                onToggle={(on) =>
                  save(
                    choices({
                      ticked: on
                        ? [...settings.ticked, model.id]
                        : settings.ticked.filter((id) => id !== model.id),
                    }),
                  )
                }
              />
            ))}
            {stray.map((id) => (
              <ModelRow
                key={id}
                model={{ id, name: id, description: null, usage: null }}
                ticked
                status="no_longer_offered"
                disabled={saving}
                onToggle={() =>
                  save(
                    choices({
                      ticked: settings.ticked.filter((other) => other !== id),
                    }),
                  )
                }
              />
            ))}
          </ul>
        )}
        {list && list.skipped > 0 ? (
          <p className="m-0 text-sm text-ink-2">
            {list.skipped} {list.skipped === 1 ? "model was" : "models were"}{" "}
            left out because {list.skipped === 1 ? "its name" : "their names"}{" "}
            cannot be used safely.
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="models-defaults-title"
        className="flex flex-col gap-2"
      >
        <h2 id="models-defaults-title" className="m-0 text-lg font-bold">
          Defaults
        </h2>
        <p className="m-0 text-sm text-ink-2">
          A run always names its model. The default is what the run panel starts
          with; you can pick another ticked model for a single run.
        </p>
        <DefaultsForm
          usable={usable}
          names={names}
          values={{
            review: settings.reviewDefault,
            resolve: settings.resolveDefault,
          }}
          suggestion={
            current && needsDefaults
              ? { id: current.id, name: current.name }
              : null
          }
          disabled={saving || list === null}
          onChange={(flow, id) =>
            save(
              choices(
                flow === "review"
                  ? { reviewDefault: id }
                  : { resolveDefault: id },
              ),
            )
          }
          onSuggest={() =>
            current &&
            save({
              ticked: settings.ticked.includes(current.id)
                ? settings.ticked
                : [...settings.ticked, current.id],
              reviewDefault: current.id,
              resolveDefault: current.id,
            })
          }
        />
        {needsDefaults ? (
          <StatusNote kind="info">
            Review and Resolve cannot run yet: choose both defaults.
          </StatusNote>
        ) : null}
      </section>
    </div>
  );
}
