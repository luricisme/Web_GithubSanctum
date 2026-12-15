"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { saveRule } from "@/app/setup/rule-sets/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TEXT, MAX_TITLE, SEVERITIES } from "@/lib/rules/limits";
import type { RuleView } from "@/lib/rules/schema";
import { StatusNote } from "../StatusNote";

type Fields = {
  title: string;
  severity: string;
  rationale: string;
  files: string;
  good: string;
  bad: string;
};

const EMPTY: Fields = {
  title: "",
  severity: "",
  rationale: "",
  files: "",
  good: "",
  bad: "",
};

const fieldsOf = (rule: RuleView | null): Fields =>
  rule
    ? {
        title: rule.title,
        severity: rule.severity,
        rationale: rule.rationale,
        files: rule.fileScope.join("\n"),
        good: rule.goodExample ?? "",
        bad: rule.badExample ?? "",
      }
    : EMPTY;

// Which form field each server error key belongs to.
const KEY: Record<string, keyof Fields> = {
  title: "title",
  severity: "severity",
  rationale: "rationale",
  fileScope: "files",
  goodExample: "good",
  badExample: "bad",
};

/**
 * Add or edit one rule. Leaving with unsaved changes asks first: the browser's own prompt on
 * reload or close, and a confirm on any in-app link or on Cancel (spec US1, scenario 9).
 */
export function RuleForm({
  ruleSetId,
  rule,
  onDone,
  prefill,
  onSaved,
}: {
  ruleSetId: number;
  rule: RuleView | null;
  onDone: () => void;
  /** Starting values of a NEW rule (feature 007, Save as rule); ignored when editing. */
  prefill?: Partial<Fields>;
  /** Called after a successful save, before `onDone`. */
  onSaved?: () => void;
}) {
  const id = useId();
  const start = (): Fields =>
    rule ? fieldsOf(rule) : { ...EMPTY, ...prefill };
  const [fields, setFields] = useState<Fields>(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const summary = useRef<HTMLDivElement>(null);
  const [initial, setInitial] = useState<Fields>(start);
  const dirty = JSON.stringify(fields) !== JSON.stringify(initial);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a[href]");
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!window.confirm("You have unsaved changes. Leave and discard them?"))
        event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const set = (key: keyof Fields) => (value: string) =>
    setFields((current) => ({ ...current, [key]: value }));

  function submit() {
    startTransition(async () => {
      const result = await saveRule({
        ruleSetId,
        ruleId: rule?.id,
        version: rule?.version,
        title: fields.title,
        severity: fields.severity,
        rationale: fields.rationale,
        fileScope: fields.files
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
        goodExample: fields.good,
        badExample: fields.bad,
      });
      if (result.ok) {
        setInitial(fields);
        setErrors({});
        setMessage(null);
        onSaved?.();
        onDone();
        return;
      }
      const mapped: Record<string, string> = {};
      for (const [key, text] of Object.entries(result.errors ?? {}))
        mapped[KEY[key] ?? "title"] = text;
      setErrors(mapped);
      setMessage(result.message);
      queueMicrotask(() => summary.current?.focus());
    });
  }

  function cancel() {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
    setInitial(fields);
    onDone();
  }

  const field = (key: keyof Fields) => ({
    id: `${id}-${key}`,
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined,
  });
  const error = (key: keyof Fields) =>
    errors[key] ? (
      <p
        id={`${id}-${key}-error`}
        className="m-0 w-fit rounded-control bg-destructive-bg px-2 py-1 text-sm text-destructive"
      >
        {errors[key]}
      </p>
    ) : null;

  return (
    <form
      className="flex flex-col gap-4 rounded-card bw-hair border-rule bg-paper-3 p-4 shadow-soft"
      aria-label={rule ? `Edit rule ${rule.title}` : "New rule"}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {message ? (
        <div ref={summary} tabIndex={-1}>
          <StatusNote kind="error">
            {message}{" "}
            {Object.keys(errors)[0] ? (
              <a href={`#${id}-${Object.keys(errors)[0]}`}>
                Go to the first one.
              </a>
            ) : null}
          </StatusNote>
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input
          {...field("title")}
          value={fields.title}
          maxLength={MAX_TITLE + 20}
          onChange={(event) => set("title")(event.target.value)}
        />
        {error("title")}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-severity`}>Default severity</Label>
        <Select
          {...field("severity")}
          value={fields.severity}
          className="w-48"
          onChange={(event) => set("severity")(event.target.value)}
        >
          <option value="">Choose…</option>
          {SEVERITIES.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
        {error("severity")}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-rationale`}>Why it matters (rationale)</Label>
        <Textarea
          {...field("rationale")}
          value={fields.rationale}
          rows={4}
          onChange={(event) => set("rationale")(event.target.value)}
        />
        <p className="m-0 text-xs text-muted">
          {fields.rationale.length} of {MAX_TEXT} characters
        </p>
        {error("rationale")}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-files`}>Files it covers (optional)</Label>
        <Textarea
          {...field("files")}
          value={fields.files}
          rows={3}
          className="font-mono"
          placeholder={
            "One pattern per line, for example\n*.groovy\nsrc/api/**"
          }
          onChange={(event) => set("files")(event.target.value)}
        />
        <p className="m-0 text-xs text-muted">Empty means all files.</p>
        {error("files")}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-good`}>Good example (optional)</Label>
          <Textarea
            {...field("good")}
            value={fields.good}
            rows={5}
            className="font-mono"
            onChange={(event) => set("good")(event.target.value)}
          />
          {error("good")}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-bad`}>Bad example (optional)</Label>
          <Textarea
            {...field("bad")}
            value={fields.bad}
            rows={5}
            className="font-mono"
            onChange={(event) => set("bad")(event.target.value)}
          />
          {error("bad")}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {rule ? "Save rule" : "Add rule"}
        </Button>
        <Button type="button" variant="outline" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
