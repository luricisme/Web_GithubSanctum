"use client";

import { useId, useState } from "react";
import { prefillRule } from "@/app/pr/review-actions";
import { createRuleSet } from "@/app/setup/rule-sets/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { RulePrefill } from "@/lib/review/prefill-rule";
import type { DraftCommentView } from "@/lib/review/schema";
import { RuleForm } from "../setup/rules/RuleForm";
import { StatusNote } from "../setup/StatusNote";

// Save as rule (spec US7): a comment becomes the start of a rule in one of my rule sets. The form is
// Setup's own, prefilled from the comment; nothing is saved until I confirm there, and the draft comment
// stays as it is. Pick a set (or make one), then edit and save.
type Step =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "failed"; message: string }
  | {
      kind: "pick";
      prefill: RulePrefill;
      sets: { id: number; name: string }[];
    }
  | { kind: "form"; prefill: RulePrefill; setId: number; setName: string }
  | { kind: "done"; setName: string };

const NEW = "new";

export function SaveAsRuleDialog({
  comment,
}: {
  comment: Pick<DraftCommentView, "id">;
}) {
  const id = useId();
  const [step, setStep] = useState<Step>({ kind: "closed" });
  const [choice, setChoice] = useState<string>("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setStep({ kind: "loading" });
    setError(null);
    const result = await prefillRule({ commentId: comment.id });
    if (!result.ok) {
      setStep({ kind: "failed", message: result.message });
      return;
    }
    setChoice(result.sets[0] ? String(result.sets[0].id) : NEW);
    setName("");
    setStep({ kind: "pick", prefill: result.prefill, sets: result.sets });
  };

  const next = async () => {
    if (step.kind !== "pick") return;
    setError(null);
    if (choice === NEW) {
      const result = await createRuleSet({ name });
      if (!result.ok || result.id === undefined) {
        setError(
          result.ok ? "The rule set could not be created." : result.message,
        );
        return;
      }
      setStep({
        kind: "form",
        prefill: step.prefill,
        setId: result.id,
        setName: name.trim(),
      });
      return;
    }
    const set = step.sets.find((s) => String(s.id) === choice);
    if (set)
      setStep({
        kind: "form",
        prefill: step.prefill,
        setId: set.id,
        setName: set.name,
      });
  };

  return (
    <>
      <Button type="button" size="xs" variant="outline" onClick={open}>
        Save as rule
      </Button>
      <Dialog
        open={step.kind !== "closed"}
        onOpenChange={(next) => !next && setStep({ kind: "closed" })}
      >
        <DialogContent data-testid="save-as-rule" closeLabel="Close">
          <DialogHeader>
            <DialogTitle>Save as rule</DialogTitle>
            <DialogDescription>
              The rule starts from this comment. Nothing is saved until you save
              the form, and the comment stays as it is.
            </DialogDescription>
          </DialogHeader>
          {step.kind === "loading" ? (
            <p className="m-0 text-sm text-muted" role="status">
              Preparing the rule…
            </p>
          ) : null}
          {step.kind === "failed" ? (
            <StatusNote kind="error">{step.message}</StatusNote>
          ) : null}
          {step.kind === "pick" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-set`}>Rule set</Label>
                <Select
                  id={`${id}-set`}
                  value={choice}
                  className="w-72 max-w-full"
                  onChange={(event) => setChoice(event.target.value)}
                >
                  {step.sets.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.name}
                    </option>
                  ))}
                  <option value={NEW}>New rule set…</option>
                </Select>
              </div>
              {choice === NEW ? (
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${id}-name`}>Name of the new rule set</Label>
                  <Input
                    id={`${id}-name`}
                    value={name}
                    className="w-72 max-w-full"
                    onChange={(event) => setName(event.target.value)}
                  />
                </div>
              ) : null}
              {error ? <StatusNote kind="error">{error}</StatusNote> : null}
              <div>
                <Button type="button" onClick={next}>
                  Continue
                </Button>
              </div>
            </div>
          ) : null}
          {step.kind === "form" ? (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-sm text-muted">
                Into the rule set{" "}
                <strong className="text-ink">{step.setName}</strong>.
              </p>
              <RuleForm
                ruleSetId={step.setId}
                rule={null}
                prefill={{
                  title: step.prefill.title,
                  rationale: step.prefill.rationale,
                  severity: step.prefill.severity ?? "",
                }}
                onSaved={() => setStep({ kind: "done", setName: step.setName })}
                onDone={() => undefined}
              />
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep({ kind: "closed" })}
                >
                  Close without saving
                </Button>
              </div>
            </div>
          ) : null}
          {step.kind === "done" ? (
            <div className="flex flex-col gap-2">
              <StatusNote kind="success">
                The rule was added to {step.setName}. Your comment is unchanged.
              </StatusNote>
              <div>
                <Button
                  type="button"
                  onClick={() => setStep({ kind: "closed" })}
                >
                  Close
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
