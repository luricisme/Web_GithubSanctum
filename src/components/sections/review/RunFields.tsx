"use client";

import { useId, type ReactNode } from "react";
import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_INSTRUCTION } from "@/lib/review/limits";

// What "AI review" and "Resolve with AI" ask before a run, in one place so the two panels cannot drift apart
// (feature 015, FR-003, FR-007, FR-008): the title with the AI mark, Model, Rule sets, Instruction, and the
// buttons level with the bottom of the box.

export function AiPanelTitle({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  return (
    <h2
      id={id}
      className="m-0 flex items-center gap-2 text-base font-medium text-ink"
    >
      <span
        aria-hidden="true"
        className="inline-block size-3 bg-pastel-sky [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"
      />
      {children}
    </h2>
  );
}

type RuleSetOption = { id: number; name: string };

const NAMES_SHOWN = 2;

/** One field, as high as Model with 2 or 50 rule sets; the checkboxes open over the page. */
function RuleSetPicker({
  ruleSets,
  ticked,
  onChange,
  disabled,
}: {
  ruleSets: readonly RuleSetOption[];
  ticked: ReadonlySet<number>;
  onChange: (next: Set<number>) => void;
  disabled: boolean;
}) {
  const id = useId();
  const chosen = ruleSets.filter((set) => ticked.has(set.id));
  const more = chosen.length - NAMES_SHOWN;
  const toggle = (ruleSet: number) => {
    const next = new Set(ticked);
    if (!next.delete(ruleSet)) next.add(ruleSet);
    onChange(next);
  };
  return (
    <div className="flex min-w-0 flex-col gap-1 lg:w-112">
      <Label id={`${id}-label`} htmlFor={`${id}-field`}>
        Rule sets
      </Label>
      {ruleSets.length === 0 ? (
        <p className="m-0 flex min-h-10 flex-wrap items-center gap-x-1 text-sm text-muted">
          No rule set applies, so the AI uses general good practice.{" "}
          <Link
            className="text-accent underline hover:text-ink"
            href="/setup/rule-sets"
          >
            Add rules in Setup
          </Link>
        </p>
      ) : (
        <Popover>
          <PopoverTrigger
            id={`${id}-field`}
            type="button"
            disabled={disabled}
            aria-labelledby={`${id}-label ${id}-value`}
            data-testid="rule-sets-field"
            className="flex h-10 w-full min-w-0 items-center gap-2 rounded-control bw-hair border-input bg-paper-3 px-3 text-left text-sm text-ink shadow-soft disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span id={`${id}-value`} className="flex min-w-0 grow gap-1">
              <span className="truncate">
                {chosen.length === 0
                  ? "None"
                  : chosen
                      .slice(0, NAMES_SHOWN)
                      .map((set) => set.name)
                      .join(", ")}
              </span>
              {more > 0 ? (
                <span className="shrink-0">{` +${more} more`}</span>
              ) : null}
            </span>
            <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0" />
          </PopoverTrigger>
          <PopoverContent aria-labelledby={`${id}-label`}>
            <ul className="m-0 max-h-64 list-none overflow-y-auto p-1">
              {ruleSets.map((set) => (
                <li key={set.id}>
                  <label className="flex items-center gap-2 rounded-control px-2 py-1.5 text-sm text-ink hover:bg-paper-2">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-accent"
                      checked={ticked.has(set.id)}
                      onChange={() => toggle(set.id)}
                    />
                    <span className="min-w-0 wrap-anywhere">{set.name}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex gap-2 bw-t-hair border-rule p-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onChange(new Set(ruleSets.map((set) => set.id)))}
              >
                Select all
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => onChange(new Set())}
              >
                Clear
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

export function RunFields({
  models,
  model,
  onModel,
  ruleSets,
  ticked,
  onTicked,
  instruction,
  onInstruction,
  placeholder,
  disabled,
  actions,
}: {
  models: readonly { id: string; name: string; usage?: string | null }[];
  model: string;
  onModel: (id: string) => void;
  ruleSets: readonly RuleSetOption[];
  ticked: ReadonlySet<number>;
  onTicked: (next: Set<number>) => void;
  instruction: string;
  onInstruction: (text: string) => void;
  placeholder: string;
  /** A run is going. */
  disabled: boolean;
  /** The buttons beside the instruction box, the run button last. */
  actions: ReactNode;
}) {
  const id = useId();
  return (
    <>
      <div className="flex flex-col gap-x-6 gap-y-3 lg:flex-row">
        <div className="flex flex-col gap-1 lg:w-56">
          <Label htmlFor={`${id}-model`}>Model</Label>
          <Select
            id={`${id}-model`}
            value={model}
            disabled={disabled || models.length === 0}
            className="w-full"
            onChange={(event) => onModel(event.target.value)}
          >
            {models.length === 0 ? (
              <option value="">No model chosen</option>
            ) : null}
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.usage ? ` (${m.usage})` : ""}
              </option>
            ))}
          </Select>
        </div>
        <RuleSetPicker
          ruleSets={ruleSets}
          ticked={ticked}
          onChange={onTicked}
          disabled={disabled}
        />
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex min-w-56 grow basis-72 flex-col gap-1">
          <Label htmlFor={`${id}-instruction`}>Instruction (optional)</Label>
          <Textarea
            id={`${id}-instruction`}
            value={instruction}
            maxLength={MAX_INSTRUCTION}
            disabled={disabled}
            className="h-28 resize-none [field-sizing:fixed]"
            placeholder={placeholder}
            onChange={(event) => onInstruction(event.target.value)}
          />
          <p className="m-0 text-xs text-muted">
            {instruction.length} of {MAX_INSTRUCTION} characters
          </p>
        </div>
        {/* Lifted by the counter's height so the run button ends level with the text box. The width is the same in
            both panels, so the box is too. */}
        <div className="flex flex-col gap-2 sm:mb-5.5 lg:w-40">{actions}</div>
      </div>
    </>
  );
}
